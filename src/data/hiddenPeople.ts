/**
 * 히든 페이지 "함께 빛난 사람들" 인물 데이터.
 * - 명단: ARCHIVE(일정·태그·코멘트)·VIDEO 제목에서 2026년 함께한 방송인을 찾았다. 현재 꾸한성은 운영자 확정 명단(2026-12-27: 꾸티뉴·김옥독·야무지·윤타미·모야·만조·야뿌·하루노츠키·다뮤 + 난워니 본인은 제외), 함께였던 꾸한성은 9/6 1주년 포스터·지력사무소 꾸한성 목록 기준. (꾸잔 = 꾸티뉴의 수장 호칭)
 *   "빈시"(워니의 별명)·"한냥"(고래시티 속 워니의 역할)은 다른 방송인이 아니라서 넣지 않았다.
 * - 이미지: 각 방송인의 SOOP 방송국 공식 프로필 이미지(image = SOOP 아이디, public/images/people/{id}.webp, 256px).
 *   user-* 이미지는 SOOP 프로필이 대표 이미지로 맞지 않아 운영자가 직접 받은 캐릭터 이미지(원본은 비공개 보관).
 *   image가 null이거나 불러오지 못하면 이름과 별빛으로 보여준다(동명 계정 판별 불가·대표 이미지 부적합 등).
 * - 아바타요·SBO 타요 스타포스 팀원은 운영자 제공 명단(2026-12-28) 기준. 태극은 방송인이 아닌 SBO 코치라 SOOP 프로필이 없어 별빛으로 보여준다.
 * - 장면은 실제 함께한 콘텐츠를 기준으로 묶었다. 한 사람은 한 장면에만 나온다(두 팀에 모두 있는 사람은 한쪽에만).
 * - 인원수는 이 목록에서 자동으로 센다 - 화면 문구에 고정 숫자를 쓰지 않는다.
 */
export type HiddenPerson = { name: string; image: string | null };
export type HiddenPeopleScene = {
  kind: "current" | "former" | "group";
  title: string;
  subtitle: string;
  people: HiddenPerson[];
};

export const HIDDEN_PEOPLE_SCENES: HiddenPeopleScene[] = [
  {
    kind: "current",
    title: "CREW · 꾸한성",
    subtitle: "함께한 꾸한성",
    people: [
      { name: "꾸티뉴", image: "aksen7833" },
      { name: "김옥독", image: "niniru" },
      { name: "야무지", image: "land4968" },
      { name: "윤타미", image: "dbsthdus111" },
      { name: "모야", image: "neul0908" },
      { name: "만조", image: "tadis6997" },
      { name: "야뿌", image: "ekrekrnfl9" },
      { name: "하루노츠키", image: "user-harunotsuki" },
      { name: "다뮤", image: "user-damyu" },
    ],
  },
  {
    kind: "former",
    title: "CREW · 꾸한성",
    subtitle: "함께였던 꾸한성",
    people: [
      { name: "엔쥬", image: "northpole" },
      { name: "서라0", image: "o0opha" },
      { name: "바먀", image: "user-bamya" },
      { name: "리카", image: "lika07" },
      { name: "냥쏘", image: "leesoi34" },
      { name: "딴딴2당", image: "dbsk0708" },
      { name: "소심해", image: "user-sosimhae" },
      { name: "임민트", image: "mint616" },
      { name: "란다", image: "top6373" },
      { name: "셀키", image: "sellkey" },
      { name: "철쑤", image: "choelssu" },
      { name: "구본좌", image: "koo2202" },
      { name: "초귀요미", image: "suupercutie" },
      { name: "영감", image: "y0unggam" },
    ],
  },
  {
    kind: "group",
    title: "아바타요",
    subtitle: "릴동파 · 가야대 · 워니의 숲",
    people: [
      { name: "타요", image: "b13246" },
      { name: "비챤", image: "viichan6" },
      { name: "하로하", image: "haroha" },
      { name: "진호", image: "jangjh5409" },
      { name: "S.드라구노프", image: "srgdragunov" },
      { name: "예다", image: "yeda1224" },
      { name: "빅토리", image: "toryvac" },
      { name: "유샥크", image: "usharko0o0" },
    ],
  },
  {
    kind: "group",
    title: "SBO · 타요 스타포스",
    subtitle: "VR 야구대회 SBO 우승",
    people: [
      { name: "고세구", image: "gosegu2" },
      { name: "뽀린걸", image: "bboringirl" },
      { name: "누눙지", image: "kgoyangyeeee" },
      { name: "달타", image: "dalta20" },
      { name: "카린야", image: "calinya" },
      { name: "플리", image: "plincess" },
      { name: "한둬얼", image: "qn308dud" },
      { name: "햇비", image: "htvv2i" },
      { name: "힌콕", image: "hinqocorv" },
      { name: "얼그레", image: "earlgre0u0" },
      { name: "추시우", image: "cjm7000" },
      { name: "태극", image: null },
    ],
  },
  {
    kind: "group",
    title: "릴파와 VR 대회",
    subtitle: "릴동파 · 스탈존 · 마법학교 · VR 목욕탕",
    people: [
      { name: "릴파", image: "lilpa0309" },
      { name: "리냐", image: "lina0108" },
      { name: "미현영", image: "nunknown314" },
      { name: "베베리", image: "hye11u" },
      { name: "최애리", image: "cherru" },
      { name: "다룽", image: "daarung22" },
      { name: "양지랖", image: "tadka56" },
    ],
  },
  {
    kind: "group",
    title: "천양의 서버와 대결",
    subtitle: "천벌서버 · 저울게임 · 인생게임 CK",
    people: [
      { name: "천양", image: "243000" },
      { name: "카나시", image: "kjhh0029" },
      { name: "카푸", image: "kappuchan" },
      { name: "지한이또", image: "jihan110" },
      { name: "한아밍", image: "kim91709" },
      { name: "파니", image: "baeksoon2" },
      { name: "임하밍", image: "imha22" },
    ],
  },
  {
    kind: "group",
    title: "중력의 놀이터",
    subtitle: "마크서든 · 감블러의 놀이터 · 하이퍼드",
    people: [
      { name: "중력", image: "vkzm14" },
      { name: "떵규", image: "sunglim001" },
      { name: "리타", image: "030jjj" },
      { name: "빡쏘", image: "soyoung6056" },
      { name: "감블러", image: "9ambler" },
      { name: "퍼드", image: "reaperd123" },
      { name: "희또", image: "heeddo0910" },
    ],
  },
  {
    kind: "group",
    title: "배틀그라운드 대회",
    subtitle: "코드컵 · 스모오라 · 수장 vs 크루원",
    people: [
      { name: "킴성태", image: "rrvv17" },
      { name: "오아", image: "legendhyuk" },
      { name: "우왁굳", image: "ecvhao" },
      { name: "비숑", image: "merryou" },
      { name: "피치", image: "nslah830" },
      { name: "도아죠", image: "heeheer0411" },
      { name: "주앵", image: "duddl34" },
    ],
  },
  {
    kind: "group",
    title: "세이·디아·디라와 종겜",
    subtitle: "종겜데이 · 더빙게임 · 똥겜",
    people: [
      { name: "봄세이", image: "yjw5067" },
      { name: "하디아", image: "eldk22" },
      { name: "박디라", image: "dila0107" },
      { name: "고여름", image: "gosummer" },
      { name: "린링", image: "mini1212" },
      { name: "해솔", image: "liloolil" },
      { name: "잭잭", image: "ayo1gg" },
    ],
  },
  {
    kind: "group",
    title: "함께한 서버",
    subtitle: "충동서버 · 숲크타 · 고래시티 · 금창서버",
    people: [
      { name: "감스트", image: "devil0108" },
      { name: "강만식", image: "rkdakstlr911" },
      { name: "김진솔", image: "kissday621" },
      { name: "나나문", image: "nanamoon777" },
      { name: "울산큰고래", image: "bach023" },
      { name: "제갈금자", image: "dlsn9911" },
    ],
  },
  {
    kind: "group",
    title: "서버와 대회를 열어준 사람들",
    subtitle: "그냥서버 · GDD · 오퍼레이션 M · 크루대전",
    people: [
      { name: "춘봉", image: "user-chunbong" },
      { name: "파이브", image: "imsofive" },
      { name: "챈나", image: "chaenna02" },
      { name: "민결희", image: "mingyeolhee" },
      { name: "대월향", image: "wjdfogur98" },
      { name: "해리", image: "user-harry" },
      { name: "마왕", image: "user-mawang" },
      { name: "류소리", image: "lemon1925" },
    ],
  },
  {
    kind: "group",
    title: "웃음이 많았던 합방",
    subtitle: "보이스피싱 게임 · 개그배우기",
    people: [
      { name: "망개", image: "mmange2" },
      { name: "찰리씨", image: "sircharlee" },
      { name: "황정민", image: "gtw0308" },
      { name: "차쯔키", image: "chachki" },
      { name: "하루비", image: "callmeharuby" },
    ],
  },
  {
    kind: "group",
    title: "로블록스 명랑운동회",
    subtitle: "아이엠브랜드 · 홍신소와 함께",
    people: [
      { name: "빙밍", image: "tleod1818" },
      { name: "마다옴", image: "madaomm" },
      { name: "캬앙", image: "kyaang123" },
      { name: "깡담비", image: "cjstkdbsl3" },
      { name: "고채린", image: "rjsdnr115" },
      { name: "라율", image: "layule" },
      { name: "아눙", image: "015234" },
      { name: "하비", image: "hibibi1" },
    ],
  },
];

export function hiddenPersonImage(id: string) {
  return `/images/people/${id}.webp`;
}
