/* Grafema — entrevista al personaje: preguntas para conocerlo; las respuestas se guardan en su perfil. */
(function () {
  'use strict';
  const G = window.G;
  const h = G.h;
  // {otro} se cambia por el nombre de otro personaje de la biblia.
  const QUESTIONS = {
    'Pasado': ['¿Cuál es tu primer recuerdo?', '¿A qué olía la casa donde creciste?', '¿Qué promesa rompiste y todavía te pesa?', '¿Quién te enseñó a mentir?', '¿Qué objeto conservas de tu infancia y por qué?', '¿De qué momento te gustaría tener una fotografía?', '¿Qué te decían de niño que no era cierto?', '¿Cuándo dejaste de sentirte joven?'],
    'Deseos y miedos': ['¿Qué quieres más que nada en el mundo?', '¿Qué estarías dispuesto a perder para conseguirlo?', '¿Qué te quita el sueño?', '¿Qué es lo peor que podrían descubrir de ti?', '¿A qué lugar no volverías nunca?', '¿Qué harías si supieras que nadie se va a enterar?', '¿Qué te da vergüenza desear?', '¿Cómo te imaginas dentro de diez años?'],
    'Carácter': ['¿Qué haces cuando te enojas de verdad?', '¿De qué te ríes cuando no deberías?', '¿Qué costumbre tuya molesta a los demás?', '¿En qué eres mejor de lo que la gente cree?', '¿Qué no perdonas?', '¿Cómo te consuelas cuando nadie te ve?', '¿Qué defecto ajeno te irrita porque también es tuyo?', '¿Cuándo fue la última vez que lloraste?'],
    'Vida diaria': ['¿Qué es lo primero que haces al despertar?', '¿Qué llevas siempre encima?', '¿Qué hay en tu mesa cuando cenas a solas?', '¿En qué gastas más de lo que deberías?', '¿Cómo suena tu voz cuando hablas con un extraño?', '¿Qué palabra repites sin darte cuenta?', '¿Qué parte de tu casa no enseñas?', '¿Qué música o qué silencio prefieres?'],
    'Los demás': ['¿Qué piensas de {otro} y nunca le has dicho?', '¿Qué cree {otro} de ti que no es verdad?', 'Si {otro} te pidiera ayuda esta noche, ¿qué harías?', '¿Qué le debes a {otro}?', '¿En quién confías y por qué?', '¿A quién extrañas?', '¿Quién te conoce mejor de lo que quisieras?', '¿Por quién mentirías ante la policía?'],
    'La historia': ['¿Qué ha cambiado en ti desde que empezó todo esto?', '¿Qué decisión tomarías de otra manera?', '¿Qué sabes que los demás todavía no saben?', '¿Cuál crees que es tu papel en esta historia?', '¿Qué tendría que pasar para que te rindieras?', '¿Qué final crees que mereces?', '¿Quién tiene la culpa de lo que pasó?', '¿Qué harás cuando todo termine?'],
  };
  const THEMES = Object.keys(QUESTIONS);
  G.interviewQuestions = QUESTIONS;
  G.isPerson = (type) => !!type && (type.icon === 'user' || /personaje|sospechoso/i.test(type.name));

  // Abre la entrevista. `others` son los nombres de otros personajes; `add({ q, a })` guarda una respuesta.
  G.interview = function interview(name, o) {
    let theme = '', current = '', count = 0;
    const asked = new Set(o.done || []);
    const question = h('p', { class: 'iv-q', 'aria-live': 'polite' }), answer = h('textarea', { class: 'textarea', rows: 6, spellcheck: 'true', lang: 'es', placeholder: 'Responde con su voz, en primera persona…', 'aria-label': 'Respuesta', 'data-autofocus': '' }), saved = h('span', { class: 'dim iv-count', 'aria-live': 'polite' });
    function next() {
      let pool = (theme ? QUESTIONS[theme] : THEMES.flatMap((t) => QUESTIONS[t])).flatMap((q) => (!q.includes('{otro}') ? [q] : o.others.map((n) => q.replace('{otro}', n))));
      const fresh = pool.filter((q) => !asked.has(q) && q !== current); pool = fresh.length ? fresh : pool.filter((q) => q !== current);
      current = pool[Math.floor(Math.random() * pool.length)]; question.textContent = current;
    }
    const keep = () => { const a = answer.value.trim(); if (!a) return false; o.add({ q: current, a }); asked.add(current); answer.value = ''; count++; saved.textContent = count === 1 ? '1 respuesta guardada' : count + ' respuestas guardadas'; return true; };
    const pick = h('select', { class: 'select sm', 'aria-label': 'Tema', style: { width: 'auto' } }, h('option', { value: '' }, 'Todos los temas'), THEMES.map((t) => h('option', { value: t }, t))); pick.addEventListener('change', () => { theme = pick.value; if (!answer.value.trim()) next(); });
    next();
    return G.modal({
      title: 'Entrevista a ' + name, width: 560,
      body: h('div', { class: 'col gap-12' }, h('div', { class: 'row' }, pick, h('span', { class: 'grow' }), saved), question, answer),
      actions: [
        { label: 'Otra pregunta', keepOpen: true, onClick: () => { keep(); next(); answer.focus(); } },
        { label: 'Terminar', onClick: () => { keep(); } },
        { label: 'Guardar y seguir', primary: true, keepOpen: true, onClick: () => { if (keep()) next(); answer.focus(); } },
      ],
    }).then(() => { keep(); return count; }); // cerrar con la X o Esc tampoco pierde lo escrito
  };
})();
