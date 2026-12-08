import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Play } from "lucide-react";
import { AdaptiveVideo } from "@/components/motion/AdaptiveVideo";
import { getTutorials } from "@/lib/tutorials.functions";
import { streamReady, tutorialAsset } from "@/lib/tutorials";

/** Presentation video the admin publishes; renders nothing until one is published. */
export function IntroVideo() {
  const { data } = useQuery({ queryKey: ["public-tutorials"], queryFn: () => getTutorials(), staleTime: 30000 });
  const [playing, setPlaying] = useState(false);
  const intro = data?.catalog.intro;
  if (!intro) return null;
  return <section className="public-wrap grid items-center gap-8 border-b border-border py-14 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:py-20" aria-labelledby="apresentacao-titulo">
    <div className="min-w-0">
      <p className="public-eyebrow"><Play className="size-3" />Apresentação</p>
      <h2 id="apresentacao-titulo" className="mt-5 break-words text-3xl font-semibold leading-tight sm:text-4xl">{intro.title}</h2>
      {intro.description && <p className="mt-5 max-w-md whitespace-pre-line text-sm leading-7 text-muted-foreground">{intro.description}</p>}
    </div>
    <div className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card">
      {playing
        ? <AdaptiveVideo file={intro.file} cover={intro.cover || undefined} adaptive={streamReady(data?.catalog, intro.file)} autoPlay className="aspect-video w-full bg-background" />
        // Nothing is downloaded until the visitor asks to watch.
        : <button type="button" onClick={() => setPlaying(true)} aria-label={`Assistir ${intro.title}`} className="group relative block aspect-video w-full bg-secondary">
          {intro.cover && <img src={tutorialAsset(intro.cover)} alt="" loading="lazy" className="size-full object-cover" />}
          <span className="absolute inset-0 m-auto grid size-16 place-items-center rounded-full bg-primary text-primary-foreground transition-transform motion-safe:group-hover:scale-110"><Play className="size-7" /></span>
        </button>}
    </div>
  </section>;
}
