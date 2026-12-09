import Navigation from "@/components/layout/Navigation";
import Hero from "@/components/hero/Hero";
import HomePrologue from "@/components/home/HomePrologue";

/** 메인 첫 화면: 배경과 메뉴는 즉시 표시하고, 제목 등장 효과는 Hero 안에서만 처리한다. */
export default function HomeExperience() {
  return (
    <>
      <Navigation />
      <main>
        <Hero />
        <HomePrologue />
      </main>
    </>
  );
}
