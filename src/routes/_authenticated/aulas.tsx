import { createFileRoute } from '@tanstack/react-router';
import { queryOptions,useSuspenseQuery } from '@tanstack/react-query';
import { AppShell } from '@/components/motion/AppShell';
import { TutorialLibrary } from '@/components/motion/TutorialLibrary';
import { getTutorials } from '@/lib/tutorials.functions';
import { pageHead } from '@/lib/head';
const options=queryOptions({queryKey:['public-tutorials'],queryFn:()=>getTutorials(),staleTime:30000});
export const Route=createFileRoute('/_authenticated/aulas')({head:()=>pageHead('Tutoriais do estúdio','Módulos e vídeos MotionMRO disponíveis dentro do seu estúdio.'),loader:({context})=>context.queryClient.ensureQueryData(options),errorComponent:({error,reset})=><p role="alert" className="p-8 text-destructive">{error instanceof Error?error.message:'Não foi possível abrir os tutoriais.'} <button className="underline" onClick={reset}>Tentar novamente</button></p>,notFoundComponent:()=><p className="p-8">Tutorial não encontrado.</p>,component:Aulas});
function Aulas(){const {data}=useSuspenseQuery(options);return <AppShell title="Tutoriais"><TutorialLibrary {...data}/></AppShell>;}
