// Your storage: where pictures you share are kept. S3 storage of your own, or
// the storage that comes with Tlon's hosting. Its settings are the %storage
// agent's, the ones Tlon uses too (Settings › Storage), and a picture goes up
// the way Tlon sends one, named the same way, so it makes no difference which
// app put it there.

const MEMEX = 'https://memex.tlon.network'; // Tlon's hosting

// a ship on Tlon's hosting, by the address it's at, as Tlon tells
export const hosted = (host = location.hostname) => host.endsWith('tlon.network') || host.endsWith('.test.tlon.systems');

// how a picture would go up: 'hosting', 's3', or '' when there's nowhere
export function way(keys, place, host) {
  const own = Boolean(keys?.accessKeyId && keys?.endpoint && keys?.secretAccessKey);
  if (hosted(host) && (place?.service === 'presigned-url' || !own)) return 'hosting';
  return own && place?.currentBucket ? 's3' : '';
}

export class Storage extends EventTarget {
  keys = null; // endpoint, accessKeyId, secretAccessKey
  place = null; // currentBucket, region, publicUrlBase, service
  here = false; // whether the settings have been read yet
  #started = false;
  #reading = null;
  #again = false;

  constructor(ship) {
    super();
    this.ship = ship;
  }

  // asked for when first needed; a change made in Settings or in Tlon is heard
  start() {
    if (this.#started) return;
    this.#started = true;
    this.ship.subscribe('storage', '/all', () => this.#read());
    this.#read();
  }

  get way() {
    return way(this.keys, this.place);
  }

  // read again after each change; one read at a time
  #read() {
    if (this.#reading) {
      this.#again = true;
      return this.#reading;
    }
    this.#reading = Promise.all([this.ship.scry('storage', '/credentials'), this.ship.scry('storage', '/configuration')])
      .then(([keys, place]) => {
        this.keys = keys['storage-update']?.credentials ?? null;
        this.place = place['storage-update']?.configuration ?? null;
      }, (err) => {
        console.warn('Storage settings not read', err);
        this.keys = null;
        this.place = null;
      })
      .then(() => {
        this.here = true;
        this.#reading = null;
        this.dispatchEvent(new Event('change'));
        if (this.#again) {
          this.#again = false;
          this.#read();
        }
      });
    return this.#reading;
  }

  // puts a file in your storage, and gives back its address for everyone
  async upload(blob, file) {
    if (!this.here) await this.#read();
    const type = blob.type || 'application/octet-stream';
    const key = `${this.ship.name}/${stamp(Date.now())}-${file}`;
    if (this.way === 'hosting') return this.#hosting(blob, type, key);
    if (this.way === 's3') return this.#s3(blob, type, key);
    throw new Error('no storage');
  }

  // Tlon's hosting: asked for a place, with a secret from your ship
  async #hosting(blob, type, key) {
    const token = await this.ship.scry('genuine', '/secret');
    const res = await fetch(`${MEMEX}/v1/${this.ship.name}/upload`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token, contentLength: blob.size, contentType: type, fileName: key }),
    });
    if (!res.ok) throw new Error(`hosting answered ${res.status}`);
    const { url, filePath } = (await res.json()) ?? {};
    if (!url || !filePath) throw new Error('hosting gave no place');
    await put(url, blob, { 'Cache-Control': 'public, max-age=3600', 'Content-Type': type });
    return filePath;
  }

  // Your own: everyone may read it. A bucket that decides that for itself
  // refuses to be told, so then it's sent again without
  async #s3(blob, type, key) {
    const { endpoint, accessKeyId, secretAccessKey } = this.keys;
    const { currentBucket: bucket, region, publicUrlBase } = this.place;
    const spaces = new URL(withScheme(endpoint)).hostname.endsWith('.digitaloceanspaces.com');
    const send = async (acl) => {
      const headers = { 'Content-Type': type };
      if (spaces) {
        headers['Cache-Control'] = 'public, max-age=3600';
        if (acl) headers['x-amz-acl'] = 'public-read';
      }
      const url = await presign({ endpoint, region: region || 'us-east-1', accessKeyId, secretAccessKey, bucket, key, acl });
      await put(url, blob, headers);
      return url;
    };
    let url;
    try {
      url = await send(true);
    } catch (err) {
      if (err.status !== 400) throw err;
      url = await send(false);
    }
    return publicUrlBase ? new URL(key, publicUrlBase).href : url.split('?')[0];
  }
}

async function put(url, body, headers) {
  const res = await fetch(url, { method: 'PUT', body, headers });
  if (!res.ok) throw Object.assign(new Error(`storage answered ${res.status}`), { status: res.status });
}

const withScheme = (endpoint) => (/https?:\/\//.test(endpoint) ? endpoint : `https://${endpoint}`);

// A time as Urbit writes one, without the ~: 2026.12.26..12.34.56..1f7c
export function stamp(ms) {
  const at = new Date(ms);
  const two = (n) => String(n).padStart(2, '0');
  const [h, m, s] = [at.getUTCHours(), at.getUTCMinutes(), at.getUTCSeconds()];
  const part = (BigInt(ms % 1000) << 64n) / 1000n;
  let text = `${at.getUTCFullYear()}.${at.getUTCMonth() + 1}.${at.getUTCDate()}`;
  if (h || m || s || part) text += `..${two(h)}.${two(m)}.${two(s)}`;
  if (part) {
    const groups = part.toString(16).padStart(16, '0').match(/.{4}/g);
    while (groups.at(-1) === '0000') groups.pop();
    text += `..${groups.join('.')}`;
  }
  return text;
}

// --- signing -------------------------------------------------------------------
// A link that lets one file be put in your bucket for the next hour, signed
// with your key (AWS's Signature Version 4), as the AWS SDK makes for Tlon. The
// key never leaves the page.

const text = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (words) => hex(await crypto.subtle.digest('SHA-256', text.encode(words)));
async function hmac(key, words) {
  const raw = typeof key === 'string' ? text.encode(key) : key;
  const made = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', made, text.encode(words));
}
// only letters, digits and -._~ go as they are
const escape = (words) => encodeURIComponent(words).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

export async function presign({ endpoint, region, accessKeyId, secretAccessKey, bucket, key, acl, when = new Date(), expires = 3600 }) {
  const at = new URL(withScheme(endpoint));
  const path = `${at.pathname.replace(/\/+$/, '')}/${[bucket, ...key.split('/')].map(escape).join('/')}`;
  const time = when.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const day = time.slice(0, 8);
  const scope = `${day}/${region}/s3/aws4_request`;
  const query = {
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Content-Sha256': 'UNSIGNED-PAYLOAD',
    'X-Amz-Credential': `${accessKeyId}/${scope}`,
    'X-Amz-Date': time,
    'X-Amz-Expires': String(expires),
    'X-Amz-SignedHeaders': 'host',
    ...(acl ? { 'x-amz-acl': 'public-read' } : {}),
    'x-id': 'PutObject',
  };
  const line = (all) => Object.keys(all).sort().map((name) => `${escape(name)}=${escape(all[name])}`).join('&');
  const request = ['PUT', path, line(query), `host:${at.host}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n');
  const toSign = ['AWS4-HMAC-SHA256', time, scope, await sha256(request)].join('\n');
  let signer = `AWS4${secretAccessKey}`;
  for (const part of [day, region, 's3', 'aws4_request']) signer = await hmac(signer, part);
  const signature = hex(await hmac(signer, toSign));
  return `${at.origin}${path}?${line({ ...query, 'X-Amz-Signature': signature })}`;
}
