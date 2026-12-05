const imperfectSubjunctive = "Se usa para deseos o peticiones vistos desde el pasado y para situaciones hipotéticas.";
const pluperfectSubjunctive = "Se usa para hechos anteriores a otro momento pasado en contextos de duda, deseo o hipótesis.";

const help = {
  presente_indicativo: [
    "Expresa lo que ocurre ahora, lo que hacemos habitualmente o lo que consideramos cierto en general.",
    "Leo las noticias todas las mañanas.", "Canto en un coro los martes.",
  ],
  preterito_imperfecto_indicativo: [
    "Describe cómo eran las cosas, qué se hacía habitualmente o qué estaba ocurriendo en el pasado.",
    "De pequeño, leía antes de dormir.", "En aquella época, cantaba todos los días.",
  ],
  preterito_perfecto_simple: [
    "Cuenta una acción acabada en un momento del pasado, a menudo con expresiones como ayer o el lunes pasado.",
    "Ayer leí tres capítulos.", "El sábado pasado cantamos en el festival.",
  ],
  futuro_simple_indicativo: [
    "Expresa una acción posterior al momento en que hablamos. También puede expresar una suposición sobre el presente.",
    "Mañana leeré el informe.", "El mes que viene cantaremos en el teatro.",
  ],
  condicional_simple: [
    "Expresa lo que ocurriría en una situación hipotética. También sirve para pedir algo con cortesía.",
    "Con más tiempo, leería más.", "¿Cantarías una canción para nosotros?",
  ],
  preterito_perfecto_compuesto_indicativo: [
    "Habla de una acción pasada relacionada con el presente. Según la variedad del español, es común con hoy, esta semana o ya.",
    "Hoy he leído tres capítulos.", "Esta semana hemos cantado dos veces.",
  ],
  preterito_pluscuamperfecto_indicativo: [
    "Indica que una acción ya había terminado antes de otro hecho o momento del pasado.",
    "Cuando llegaste, ya había leído el mensaje.", "Antes del descanso, ya habíamos cantado dos canciones.",
  ],
  preterito_anterior: [
    "En narraciones literarias, indica que una acción terminó inmediatamente antes de otra acción pasada.",
    "Apenas hube leído la carta, salí de casa.", "En cuanto hubieron cantado, se apagaron las luces.",
  ],
  futuro_compuesto_indicativo: [
    "Indica que una acción ya estará terminada en un momento futuro. También puede expresar una suposición sobre el pasado.",
    "Para las ocho, ya habré leído el informe.", "Cuando vuelvas, ya habremos cantado.",
  ],
  condicional_compuesto: [
    "Expresa lo que habría ocurrido en el pasado si las circunstancias hubieran sido otras.",
    "Con más tiempo, habría leído el informe.", "Con un micrófono, habríamos cantado para todo el público.",
  ],
  presente_subjuntivo: [
    "Se usa para hablar de deseos, dudas, peticiones o valoraciones sobre el presente o el futuro.",
    "Espero que leas el mensaje.", "Ojalá cantes en el festival.",
  ],
  preterito_imperfecto_subjuntivo_ra: [
    imperfectSubjunctive,
    "Querían que leyera el informe.", "Me gustaría que cantaras conmigo.",
  ],
  preterito_imperfecto_subjuntivo_se: [
    imperfectSubjunctive,
    "Querían que leyese el informe.", "Me gustaría que cantases conmigo.",
  ],
  futuro_simple_subjuntivo: [
    "Expresa una situación hipotética. Hoy aparece sobre todo en textos jurídicos, administrativos o antiguos.",
    "Quien leyere el aviso deberá firmar.", "Quien cantare fuera de turno quedará descalificado.",
  ],
  preterito_perfecto_compuesto_subjuntivo: [
    "Expresa una acción ya terminada en un contexto de duda, deseo o valoración. También puede referirse a lo que estará terminado en el futuro.",
    "Me alegra que hayas leído mi carta.", "Me alegra que hayas cantado con nosotros.",
  ],
  preterito_pluscuamperfecto_subjuntivo_ra: [
    pluperfectSubjunctive,
    "Ojalá hubiera leído el aviso a tiempo.", "Si hubiera cantado, me habrían oído.",
  ],
  preterito_pluscuamperfecto_subjuntivo_se: [
    pluperfectSubjunctive,
    "Ojalá hubiese leído el aviso a tiempo.", "Si hubiese cantado, me habrían oído.",
  ],
  futuro_compuesto_subjuntivo: [
    "Expresa una acción hipotética ya terminada antes de otro hecho. Hoy se usa principalmente en textos jurídicos o administrativos.",
    "Quien hubiere leído las bases podrá participar.", "Quien hubiere cantado en la primera ronda podrá continuar.",
  ],
  imperativo_afirmativo: [
    "Se usa para dar una instrucción, hacer una petición o decirle a alguien que haga algo.",
    "Lee el primer párrafo en voz alta.", "Canta un poco más alto.",
  ],
  imperativo_negativo: [
    "Se usa para pedirle a alguien que evite una acción o para prohibirla. En la prueba, escribe también no.",
    "No leas el final todavía.", "No cantes tan alto.",
  ],
  infinitivo: [
    "Es la forma con la que se busca el verbo en el diccionario. En esta pregunta se parte del gerundio.",
    "leyendo → leer", "cantando → cantar",
  ],
  gerundio: [
    "Expresa una acción en curso o que sucede al mismo tiempo que otra.",
    "Sigue leyendo hasta el final.", "Está cantando en el pasillo.",
  ],
  participio: [
    "Se usa con haber en los tiempos compuestos. También puede describir el estado que resulta de una acción.",
    "He leído tu mensaje.", "Han cantado dos canciones.",
  ],
  infinitivo_compuesto: [
    "Se forma con haber y el participio. Presenta la acción como terminada antes del momento del que se habla.",
    "Gracias por haber leído mi mensaje.", "Gracias por haber cantado con nosotros.",
  ],
  gerundio_compuesto: [
    "Se forma con habiendo y el participio. Señala que una acción terminó antes de la acción principal.",
    "Habiendo leído el aviso, firmó el documento.", "Habiendo cantado, se retiró del escenario.",
  ],
};

export function quizFormHelp(form, verb) {
  const [description, reading, singing] = help[form];
  return { description, example: verb === "leer" || verb === "leerse" ? singing : reading };
}
