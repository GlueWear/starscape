// Telling a ship's name from any other word, so the ~ can be left off. Names are
// made of these syllables and no others.

const FIRST = (
  'dozmarbinwansamlitsighidfidlissogdirwacsabwissibrigsoldopmodfoglidhopdardorlorhodfolrintogsilmirholpas'
  + 'lacrovlivdalsatlibtabhanticpidtorbolfosdotlosdilforpilramtirwintadbicdifrocwidbisdasmidloprilnardapmol'
  + 'sanlocnovsitnidtipsicropwitnatpanminritpodmottamtolsavposnapnopsomfinfonbanmorworsipronnorbotwicsocwat'
  + 'dolmagpicdavbidbaltimtasmalligsivtagpadsaldivdactansidfabtarmonranniswolmispallasdismaprabtobrollatlon'
  + 'nodnavfignomnibpagsopralbilhaddocridmocpacravripfaltodtiltinhapmicfanpattaclabmogsimsonpinlomrictapfir'
  + 'hasbosbatpochactidhavsaplindibhosdabbitbarracparloddosbortochilmactomdigfilfasmithobharmighinradmashal'
  + 'raglagfadtopmophabnilnosmilfopfamdatnoldinhatnacrisfotribhocnimlarfitwalrapsarnalmoslandondanladdovriv'
  + 'bacpollaptalpitnambonrostonfodponsovnocsorlavmatmipfip'
).match(/.../g);
const SECOND = (
  'zodnecbudwessevpersutletfulpensytdurwepserwylsunrypsyxdyrnuphebpeglupdepdysputlughecryttyvsydnexlunmep'
  + 'lutseppesdelsulpedtemledtulmetwenbynhexfebpyldulhetmevruttylwydtepbesdexsefwycburderneppurrysrebdennut'
  + 'subpetrulsynregtydsupsemwynrecmegnetsecmulnymtevwebsummutnyxrextebfushepbenmuswyxsymselrucdecwexsyrwet'
  + 'dylmynmesdetbetbeltuxtugmyrpelsyptermebsetdutdegtexsurfeltudnuxruxrenwytnubmedlytdusnebrumtynseglyxpun'
  + 'resredfunrevrefmectedrusbexlebduxrynnumpyxrygryxfeptyrtustyclegnemfermertenlusnussyltecmexpubrymtucfyl'
  + 'lepdebbermughuttunbylsudpemdevlurdefbusbeprunmelpexdytbyttyplevmylwedducfurfexnulluclennerlexrupnedlec'
  + 'rydlydfenwelnydhusrelrudneshesfetdesretdunlernyrsebhulrylludremlysfynwerrycsugnysnyllyndyndemluxfedsed'
  + 'becmunlyrtesmudnytbyrsenwegfyrmurtelreptegpecnelnevfes'
).match(/.../g);

// ~zod, ~marzod, ~sampel-palnet, a moon or a comet. With or without the ~
export function toShip(text) {
  const name = text.trim().toLowerCase().replace(/^~/, '');
  const known = SECOND.includes(name) || name.split(/--?/).every((word) =>
    word.length === 6 && FIRST.includes(word.slice(0, 3)) && SECOND.includes(word.slice(3)));
  return known && name.split(/--?/).length <= 8 ? `~${name}` : null;
}
