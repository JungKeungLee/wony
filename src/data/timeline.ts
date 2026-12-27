import type { TimelineMonthData } from "@/lib/types";

/**
 * 2026 Timeline 월별 문구(12/28 운영자 확정, ARCHIVE·VIDEO 기록 기준). quote는 히든 페이지 W 별자리 자막에도 그대로 쓰인다.
 * 실제 사진이 준비되면 images 배열의 경로만 교체하면 된다.
 * (public/images/timeline/{월}/ 폴더에 파일을 넣고 경로를 맞추면 됨)
 * images[0]은 대표 이미지, 나머지는 추가 이미지로 사용된다.
 */
export const TIMELINE_DATA: TimelineMonthData[] = [
  {
    month: 1,
    monthLabel: "JANUARY",
    date: "2026.01",
    title: "웃음으로 연 2026년",
    description: "멸망전과 첫 커머스, 꾸한성 친구들과의 합방으로 바쁘게 시작한 한 달이었어요.",
    quote: "올해도 함께 좋은 추억을 만들어가요.",
    images: [
      "/images/timeline/01/01.webp",
      "/images/timeline/01/02.webp",
      "/images/timeline/01/03.webp",
    ],
  },
  {
    month: 2,
    monthLabel: "FEBRUARY",
    date: "2026.02",
    title: "짧지만 뜨거웠던 겨울",
    description: "KSL 24시간 벌칙 방송부터 릴동파 연습까지, 짧은 달을 꽉 채웠어요.",
    quote: "함께라서 춥지 않았어요.",
    images: ["/images/timeline/02/01.webp", "/images/timeline/02/02.webp"],
  },
  {
    month: 3,
    monthLabel: "MARCH",
    date: "2026.03",
    title: "금메달과 생일이 있던 봄",
    description: "릴동파 금메달과 MVP, 아바타요 친구들, 그리고 많은 축하 속에 생일을 맞았어요.",
    quote: "축하와 웃음이 가득했던 봄의 시작.",
    images: [
      "/images/timeline/03/01.webp",
      "/images/timeline/03/02.webp",
      "/images/timeline/03/03.webp",
    ],
  },
  {
    month: 4,
    monthLabel: "APRIL",
    date: "2026.04",
    title: "새로운 도전과 인사",
    description: "처음 해 본 오버워치 CK와 서버 생활, 그리고 철쑤와 아쉬운 인사를 나눈 한 달이었어요.",
    quote: "이 계절이 오래도록 기억에 남기를.",
    images: ["/images/timeline/04/01.webp", "/images/timeline/04/02.webp"],
  },
  {
    month: 5,
    monthLabel: "MAY",
    date: "2026.05",
    title: "서버 속 또 다른 하루",
    description: "숲크타와 고래시티에서 또 다른 이름으로 웃고 떠들었던 한 달이었어요.",
    quote: "매일이 새로운 이야기였던 5월.",
    images: [
      "/images/timeline/05/01.webp",
      "/images/timeline/05/02.webp",
      "/images/timeline/05/03.webp",
    ],
  },
  {
    month: 6,
    monthLabel: "JUNE",
    date: "2026.06",
    title: "놀이터에서 보낸 초여름",
    description: "감블러와 중력의 놀이터, 수장님들과의 벽킬내기로 북적였던 한 달이었어요.",
    quote: "함께라서 더 즐거웠던 우리의 놀이터.",
    images: ["/images/timeline/06/01.webp", "/images/timeline/06/02.webp"],
  },
  {
    month: 7,
    monthLabel: "JULY",
    date: "2026.07",
    title: "뜨거운 여름의 한가운데",
    description: "멸망전과 워니랜드, 한 달 가까이 이어진 삼국지까지 뜨거웠던 여름이었어요.",
    quote: "여름보다 뜨거웠던 우리의 마음.",
    images: [
      "/images/timeline/07/01.webp",
      "/images/timeline/07/02.webp",
      "/images/timeline/07/03.webp",
    ],
  },
  {
    month: 8,
    monthLabel: "AUGUST",
    date: "2026.08",
    title: "한여름 밤의 기억",
    description: "스탈존과 아르마 대회를 지나, 하루를 그림일기로 마무리하기 시작했어요.",
    quote: "하루의 끝을 그림일기로 남기던 여름밤.",
    images: ["/images/timeline/08/01.webp", "/images/timeline/08/02.webp"],
  },
  {
    month: 9,
    monthLabel: "SEPTEMBER",
    date: "2026.09",
    title: "꾸한성과 함께한 1년",
    description: "꾸한성 1주년에 영상 편지를 나누고, 미니 콘서트로 9월을 마무리했어요.",
    quote: "계절이 바뀌어도 마음은 그대로.",
    images: [
      "/images/timeline/09/01.webp",
      "/images/timeline/09/02.webp",
      "/images/timeline/09/03.webp",
    ],
  },
  {
    month: 10,
    monthLabel: "OCTOBER",
    date: "2026.10",
    title: "새 모습, 그리고 SBO 우승",
    description: "새 아바타를 공개하고, 부상을 딛고 타요 스타포스와 함께 SBO 우승을 차지했어요.",
    quote: "함께 웃고 울며 들어 올린 우승컵.",
    images: ["/images/timeline/10/01.webp", "/images/timeline/10/02.webp"],
  },
  {
    month: 11,
    monthLabel: "NOVEMBER",
    date: "2026.11",
    title: "직접 준비한 즐거움",
    description: "보이스피싱 게임과 더빙게임을 직접 열고, 공약이던 촉각슈트까지 해낸 한 달이었어요.",
    quote: "남은 시간도 함께 걸어가요.",
    images: [
      "/images/timeline/11/01.webp",
      "/images/timeline/11/02.webp",
      "/images/timeline/11/03.webp",
    ],
  },
  {
    month: 12,
    monthLabel: "DECEMBER",
    date: "2026.12",
    title: "2026년의 마지막 페이지",
    description: "3주년을 함께 축하하며, 다양한 콘텐츠로 2026년의 마지막 페이지를 채웠어요.",
    quote: "내년에도, 그다음 해에도 계속 함께하길.",
    images: [
      "/images/timeline/12/01.webp",
      "/images/timeline/12/02.webp",
      "/images/timeline/12/03.webp",
      "/images/timeline/12/04.webp",
    ],
    featured: true,
  },
];
