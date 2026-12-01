import { createFileRoute,Link } from '@tanstack/react-router';
import { queryOptions,useSuspenseQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { TutorialLibrary } from '@/components/motion/TutorialLibrary';
import { getTutorials } from '@/lib/tutorials.functions';
import { pageHead } from '@/lib/head';
const options=queryOptions({queryKey:['public-tutorials'],queryFn:()=>getTutorials(),staleTime:30000});
export const Route=createFileRoute('/tutoriais')({head:()=>pageHead('Tutoriais','Assista aos módulos e vídeos públicos da academia MotionMRO.'),loader:({context})=>context.queryClient.ensureQueryData(options),component:Tutorials});
function Tutorials(){const {data}=useSuspenseQuery(options);return <main className="min-h-screen bg-background px-5 text-foreground"><nav className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 border-b border-border py-5"><Link to="/" className="text-xl font-semibold">Motion<span className="text-primary">MRO</span></Link><div className="flex gap-2"><Button variant="ghost" asChild><Link to="/">Início</Link></Button><Button variant="outline" asChild><Link to="/dashboard">Meu estúdio</Link></Button></div></nav><TutorialLibrary {...data}/></main>;}
