"use client";

import { motion, useReducedMotion } from "framer-motion";

type MessageBlock = {
  /** \n으로 줄바꿈을 표현한다. whitespace-pre-line으로 그대로 렌더링된다. */
  text: string;
  /** quote: 문장을 별도로 강조. playful: 산책 드립처럼 살짝 가벼운 톤. 생략하면 기본 문단. */
  variant?: "quote" | "playful";
};

/**
 * 워니에게 보내는 2026년 마지막 메시지 전문.
 * 문구를 수정하려면 이 배열만 고치면 된다 - 한 항목이 한 문단(fade-up 단위)이다.
 */
const MESSAGE_BLOCKS: MessageBlock[] = [
  { text: "2026년에도 참 많은 일들이 있었습니다." },
  {
    text: "오랫동안 함께했던 워냥이 중에는\n각자의 일상으로 돌아가 잠시 자리를 비운 사람도 있었고,\n아쉽게도 다른 길을 걷게 된 사람도 있었습니다.",
  },
  {
    text: "하지만 그 빈자리에 또 새로운 워냥이들이 하나둘 찾아왔고,\n처음에는 서로 낯설었던 사람들이 어느새 함께 웃고 이야기하며\n새로운 추억을 만들어갔습니다.",
  },
  {
    text: "방금 별빛 속을 지나간 수많은 이름처럼\n꾸한성 친구들, 합방과 대회, 서버에서 만난 사람들까지\n올해 워니의 방송에는 정말 많은 사람들이 함께했습니다.",
  },
  {
    text: "그렇게 돌아보면 2026년은\n누군가와 작별하기도 하고,\n또 새로운 누군가를 만나기도 하면서\n계속해서 새로운 이야기를 써 내려간 한 해였던 것 같습니다.",
  },
  { text: "항상 즐겁고 행복한 순간만 있었던 것은 아니었습니다." },
  {
    text: "때로는 마음이 힘든 날도 있었고,\n속상한 일이 생기기도 했고,\n생각처럼 잘 풀리지 않는 순간도 있었습니다.",
  },
  { text: "아쉬웠던 순간도, 행복했던 순간도\n이제는 모두\n소중한 추억으로 간직할 수 있었으면 좋겠습니다." },
  { text: "그리고 힘든 순간이 찾아올 때마다\n혼자가 아니라 함께 있다는 것을 기억했으면 좋겠습니다." },
  {
    text: "슬프고 힘든 일은 함께 나누면서 조금씩 덜어내고,\n행복하고 기쁜 일은 함께 웃으면서 두 배로 만들어가는 것.",
    variant: "quote",
  },
  { text: "앞으로도 워니와 워냥이들이\n그렇게 서로에게 힘이 되어줄 수 있었으면 좋겠습니다." },
  {
    text: "방송을 하다 보면\n워냥이들이 말을 안 들어서 혼내고 싶을 때도 있었을 것이고,\n가끔은 정말 미울 때도 있었을 것 같습니다.",
  },
  {
    text: "그래도 항상 웃으면서 받아주고,\n함께 장난쳐주고,\n우리와 많은 순간을 함께 만들어준 워니에게\n정말 고맙다는 말을 전하고 싶습니다.",
  },
  {
    text: "덕분에 평범하게 지나갈 수도 있었던 날들이\n사진으로 남고,\n영상으로 남고,\n이렇게 다시 꺼내볼 수 있는 추억이 되었습니다.",
  },
  {
    text: "어쩌면 워니는\n방송이 끝나고 혼자 남은 시간에\n스스로를 돌아보며\n고민했던 날도 있었을지 모르겠습니다.",
  },
  // 시상식: 2026 SOOP 스트리머 대상(12/26, 상암 SOOP 콜로세움). 공식 수상자 명단에 '난워니'는 없어 횟수는 쓰지 않고,
  // 함께 방송한 사람들(꾸티뉴·한둬얼·고세구·비챤·타요·빅토리·차쯔키·하루비 등)이 수상한 사실만 담는다.
  {
    text: "그래서 12월 26일 SOOP 시상식에서\n워니와 함께 방송을 만들어온 이름들이 하나둘 불리던 순간이\n더 오래 마음에 남았습니다.",
  },
  { text: "그 순간만큼은 워니도\n'나, 지금까지 정말 잘해왔구나'\n하고 스스로에게 말해줄 수 있었으면 좋겠습니다." },
  {
    text: "우리가 함께한 이유는\n완벽한 워니를 보고 싶어서가 아니라,\n워니라는 사람의 방송이 좋았기 때문입니다.",
    variant: "quote",
  },
  { text: "그러니 스스로를 조금 더 믿고,\n다른 누구의 속도가 아닌\n워니만의 속도로 천천히 나아가도 괜찮습니다." },
  { text: "그리고 앞으로는...", variant: "playful" },
  {
    text: "산책은 조금만 자제하고,\n워니 방송에 더욱 집중하는 워냥이들이 되도록 노력하겠습니다.",
    variant: "playful",
  },
  { text: "물론 잘 지켜질지는 모르겠지만요.", variant: "playful" },
  { text: "그래도 워니를 응원하는 마음만큼은\n앞으로도 변하지 않을 거예요." },
  { text: "2026년의 수많은 순간을 함께 만들어줘서 고맙습니다." },
  { text: "시간이 지나 이 사이트를 다시 보게 되는 날에도" },
  { text: "그때 정말 즐거웠지", variant: "quote" },
  { text: "라고 웃으면서 이야기할 수 있었으면 좋겠습니다." },
  { text: "그리고 2027년에는" },
  { text: "올해의 아쉬웠던 기억은\n웃으며 돌아볼 수 있는 추억이 되고," },
  {
    text: "더 많이 웃고,\n좋은 사람들과 더 많은 추억을 만들고,\n하고 싶은 일들을 마음껏 하면서\n올해보다 더 행복한 순간들로 가득했으면 좋겠습니다.",
  },
  { text: "'미안해'라는 말보다\n'고마워', '감사해'라는 말이\n더 많이 오가는 한 해가 되었으면 좋겠습니다." },
  { text: "워니도,\n그리고 모든 워냥이들도" },
  { text: "건강하고 행복한 한 해를 보내기를 바랍니다." },
  { text: "언제나 고맙습니다." },
  { text: "2027년에도 잘 부탁드립니다. ✦" },
];

function blockClassName(variant: MessageBlock["variant"]) {
  if (variant === "quote") {
    return "font-serif-kr text-lg italic leading-loose text-star/80 sm:text-xl";
  }
  if (variant === "playful") {
    return "font-serif-kr text-base italic leading-loose text-text-soft sm:text-lg";
  }
  return "font-serif-kr text-base leading-loose text-text sm:text-lg";
}

export default function SurpriseMessage() {
  const prefersReducedMotion = useReducedMotion();

  return (
    <section className="px-6 pb-12 pt-32 sm:pb-16 sm:pt-40">
      <div className="mx-auto flex max-w-[700px] flex-col items-center gap-16 text-center sm:gap-20">
        {MESSAGE_BLOCKS.map((block, i) => (
          // 문단 안의 줄이 하나씩 흐림에서 선명하게 떠오른다(줄 사이에 짧은 쉼). 강조 문장은 조금 더 천천히.
          <motion.p
            key={i}
            initial="hidden"
            whileInView="shown"
            viewport={{ once: true, margin: "-15% 0px" }}
            variants={{
              hidden: {},
              shown: { transition: { staggerChildren: prefersReducedMotion ? 0 : block.variant === "quote" ? 0.5 : 0.32 } },
            }}
            // break-keep: 좁은 화면에서 한글 단어 중간("아니었습 / 니다")이 아니라 띄어쓰기에서만 줄을 바꾼다.
            className={`caption-legible break-keep ${blockClassName(block.variant)}`}
          >
            {block.text.split("\n").map((line, li) => (
              <motion.span
                key={li}
                className="block"
                variants={{
                  hidden: prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 10, filter: "blur(5px)" },
                  shown: prefersReducedMotion
                    ? { opacity: 1, transition: { duration: 0.4 } }
                    : { opacity: 1, y: 0, filter: "blur(0px)", transition: { duration: block.variant === "quote" ? 1.3 : 1, ease: "easeOut" } },
                }}
              >
                {line}
              </motion.span>
            ))}
          </motion.p>
        ))}
      </div>
    </section>
  );
}
