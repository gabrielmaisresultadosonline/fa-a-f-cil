/** Planner instruction: the AI alone decides which moments need a person, and then describes that image. */
export const FACE_PLAN_RULE = 'Imagem com o rosto do cliente: SIM — somente quando um trecho realmente pedir uma pessoa em cena (fundo, cenário ou ilustração com gente), preencha "gerarComRosto" com uma descrição curta da imagem em português (ação, cenário, enquadramento, iluminação), sempre com UMA pessoa, que será o próprio cliente; nos demais trechos use "". Não use em todos os trechos.';

