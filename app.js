const DEMO_QUESTIONS = [
  {id:'s-r1',title:'Equal chance',topic:'Sampling Methods',level:'Foundation',prompt:'What makes a sample random?',choices:['The easiest sites are chosen first.','Every possible site has a chance of being selected.','Sites are always chosen at equal distances.','Only the largest land-use group is measured.'],answerIndex:1,explanation:'In random sampling, all possible sites have a chance of selection. Numbering sites and using random numbers helps reduce personal choice.'},
  {id:'s-r2',title:'A limit of random sampling',topic:'Sampling Methods',level:'Core',prompt:'Which is a possible limitation of a small random sample?',choices:['It can never be used in fieldwork.','It always follows a fixed transect.','It may miss an important part of the study area by chance.','It guarantees that every land-use type is represented.'],answerIndex:2,explanation:'Random selection reduces deliberate choice, but a small sample can still be unrepresentative by chance. A random method does not guarantee that every subgroup is included.'},
  {id:'s-s1',title:'Regular intervals',topic:'Sampling Methods',level:'Foundation',prompt:'How is a systematic sample commonly collected along a transect?',choices:['Choose a starting point, then sample at fixed intervals.','Sample only where the readings look unusual.','Divide the area into groups and sample each group.','Select sites by asking passers-by.'],answerIndex:0,explanation:'Systematic sampling follows a regular pattern. A fieldworker can choose a starting point and then collect data at set distances or time intervals.'},
  {id:'s-s2',title:'A systematic advantage',topic:'Sampling Methods',level:'Core',prompt:'Why can systematic sampling be useful when studying change from a river bank towards the channel?',choices:['It removes the need to record locations.','Evenly spaced readings can show how conditions change along a gradient.','It selects every landscape group in proportion to its area.','It prevents all measurement error.'],answerIndex:1,explanation:'A regular series of readings along a transect makes it easier to observe how a variable changes across a gradient. The method does not remove measurement error.'},
  {id:'s-s3',title:'A systematic limitation',topic:'Sampling Methods',level:'Stretch',prompt:'A fieldworker samples every 10 metres. Which issue could make the results biased?',choices:['The landscape has a repeating pattern that matches the 10-metre interval.','The first point was recorded with a unit.','The transect has a clear start point.','The same method is used at each site.'],answerIndex:0,explanation:'If a repeating pattern lines up with the sampling interval, the sample may repeatedly include or miss the same features. Changing the interval or using another design may help.'},
  {id:'s-t1',title:'Sampling each group',topic:'Sampling Methods',level:'Foundation',prompt:'What is the key first step in stratified sampling?',choices:['Ignore differences within the study area.','Divide the area into meaningful groups, or strata.','Place all sample sites at one end of a transect.','Choose only the most accessible group.'],answerIndex:1,explanation:'Stratified sampling begins by defining meaningful groups. A sample is then taken from each stratum so that important parts of the area are represented.'},
  {id:'s-t2',title:'Proportional strata',topic:'Sampling Methods',level:'Core',prompt:'A beach is divided into upper, middle and lower zones. What would a proportional stratified plan do?',choices:['Take the same number from one zone only.','Sample each zone in relation to its share of the study area.','Choose all sites from the easiest zone.','Set fixed time intervals without identifying zones.'],answerIndex:1,explanation:'Proportional stratified sampling takes a share of the sample from each group that reflects the group’s share of the whole. This helps keep larger and smaller zones represented appropriately.'},
  {id:'s-t3',title:'Why use stratified sampling?',topic:'Sampling Methods',level:'Core',prompt:'When is stratified sampling especially useful?',choices:['When the study area has distinct groups that all need representation.','When there is no way to identify groups.','When only one reading is needed.','When a researcher wants to avoid recording where data came from.'],answerIndex:0,explanation:'Stratified sampling is useful in a varied area where meaningful groups—such as land-use zones or beach sections—should each be included.'},
  {id:'s-choose',title:'Match the method to the question',topic:'Sampling Methods',level:'Stretch',prompt:'A team wants to compare vegetation in three clearly different zones of a park. Which method best ensures every zone is included?',choices:['Stratified sampling, with sites selected from each zone.','Random sampling from only the entrance path.','Systematic sampling without recording the zones.','Convenience sampling at the car park.'],answerIndex:0,explanation:'The zones are meaningful groups, so stratified sampling ensures each one is represented. Sites within each zone can be selected randomly or systematically, depending on the research question.'},
  {id:'f-tape',title:'Measure a transect',topic:'Fieldwork Measurement',level:'Foundation',prompt:'Which tool is suitable for measuring a transect distance or setting fixed sampling intervals?',choices:['A clinometer only.','A measuring tape or trundle wheel.','A roundness chart.','A stopwatch by itself.'],answerIndex:1,explanation:'A tape or trundle wheel measures distance. The measured line can also be used to set equal intervals for a systematic sample.'},
  {id:'f-depth',title:'Read river depth',topic:'Fieldwork Measurement',level:'Foundation',prompt:'How should a ranging pole or metre rule be held when measuring water depth at a safe, approved site?',choices:['Vertically, with the scale read carefully.','Flat on the water surface.','At a different angle for every reading.','Only above the bank, without a depth reading.'],answerIndex:0,explanation:'Hold the pole vertically and read the scale consistently. Take readings at marked points along the transect and follow the teacher’s risk assessment.'},
  {id:'f-slope',title:'Measure a gradient',topic:'Fieldwork Measurement',level:'Core',prompt:'A fieldworker needs the angle of a beach slope. Which tool is most suitable?',choices:['A clinometer used with a vertical ranging pole.','Callipers used on a pebble.','A roundness chart on its own.','A trundle wheel without an angle reading.'],answerIndex:0,explanation:'A clinometer measures an angle. Used with a vertical ranging pole, it can measure beach gradient or river-bed slope; repeat readings and average them for reliability.'},
  {id:'f-pebble',title:'Measure pebble shape',topic:'Fieldwork Measurement',level:'Core',prompt:'How can a fieldworker record pebble size and roundness systematically?',choices:['Use callipers or a ruler for pebble axes and compare shape with a roundness chart.','Use a clinometer to measure every pebble’s slope.','Time a float and infer the pebble’s length.','Measure only the single roundest pebble.'],answerIndex:0,explanation:'Measure the long, intermediate and short axes with callipers or a ruler. A roundness chart is used separately to classify shape; sample a representative group.'},
  {id:'f-speed',title:'Estimate surface speed',topic:'Fieldwork Measurement',level:'Stretch',prompt:'What does a float timed over a measured distance estimate?',choices:['River discharge directly.','Surface water speed, which can be affected by wind or obstacles.','The cross-section-average velocity exactly.','The depth of every point in the channel.'],answerIndex:1,explanation:'Distance divided by travel time estimates the float’s surface speed. It is not the cross-section-average velocity or discharge; a flowmeter can provide more direct speed readings at measured points.'},
  {id:'f-safe',title:'Work safely',topic:'Fieldwork Measurement',level:'Foundation',prompt:'What should students do before collecting river measurements?',choices:['Wade into deep or fast water to reach the centre.','Follow the risk assessment, use a safe position and work under appropriate supervision.','Work alone so measurements are quicker.','Ignore changing water conditions once a transect is started.'],answerIndex:1,explanation:'Never wade into deep or fast water for a measurement. Follow the teacher’s risk assessment, work from a safe position and stop if conditions change.'},
  {id:'f-adv1',title:'Tool advantages · Q1',topic:'Fieldwork Measurement',level:'Foundation',prompt:'Which of the following is an advantage of a measuring tape / trundle wheel?',choices:['It is simple, cheap and portable, and can measure long distances quickly.','It gives highly accurate readings on wet, slippery ground.','It removes the need to repeat measurements.','It can measure slope gradient directly.'],answerIndex:0,explanation:'A measuring tape or trundle wheel is simple to use, portable and useful for measuring long distances quickly. On wet or slippery ground a wheel may slip, so the surface can cause distance error.'},
  {id:'f-adv2',title:'Tool advantages · Q2',topic:'Fieldwork Measurement',level:'Foundation',prompt:'What is one advantage of the ranging pole / metre rule?',choices:['It automatically records water depth.','It stays vertical by itself even in fast currents.','It has a clear scale and is easy to read at fixed sampling points along a transect.','It can classify pebble roundness.'],answerIndex:2,explanation:'Its clear scale is easy to read when measurements are taken at fixed points along a transect. The user still needs to hold the pole correctly and read the scale.'},
  {id:'f-adv3',title:'Tool advantages · Q3',topic:'Fieldwork Measurement',level:'Core',prompt:'Why is a clinometer useful in river and beach fieldwork?',choices:['It measures sediment size precisely.','It tests water pH and dissolved oxygen.','It records river speed continuously.','It can express slope gradient as an angle, so steepness can be compared between sites.'],answerIndex:3,explanation:'A clinometer measures an angle that represents slope gradient, allowing steepness to be compared between sites. It does not measure sediment size, water chemistry or river speed.'},
  {id:'f-adv4',title:'Tool advantages · Q4',topic:'Fieldwork Measurement',level:'Core',prompt:'Which of the following is an advantage of callipers and a roundness chart?',choices:['They eliminate all human judgement.','They allow precise three-axis measurement of pebbles and a simple roundness classification.','They are only used to measure water depth.','They require no sampling selection.'],answerIndex:1,explanation:'Callipers can measure pebble axes precisely, while a roundness chart provides a simple classification. The chart still relies on observer judgement, and the pebble sample should be representative.'},
  {id:'f-adv5',title:'Tool advantages · Q5',topic:'Fieldwork Measurement',level:'Stretch',prompt:'Compared with the float-and-stopwatch method, what is an advantage of a flowmeter?',choices:['It costs nothing and needs no equipment.','It can test turbidity on site.','It measures pebble roundness directly.','It is less affected by wind and surface debris, and gives more accurate, continuous readings.'],answerIndex:3,explanation:'A flowmeter is less affected by wind and floating surface debris and can give more accurate, continuous speed readings. A float instead estimates surface speed from distance and time.'},
  {id:'f-lim6',title:'Tool limitations · Q6',topic:'Fieldwork Measurement',level:'Foundation',prompt:'What is a main limitation of a trundle wheel on a beach?',choices:['It is too heavy to carry.','It cannot measure length at all.','It may slip on wet, slippery ground, causing distance error.','It always bends in strong wind.'],answerIndex:2,explanation:'A trundle wheel can slip on wet, slippery ground, making the measured distance inaccurate. Repeating readings and choosing a safe, suitable route can help identify problems.'},
  {id:'f-lim7',title:'Tool limitations · Q7',topic:'Fieldwork Measurement',level:'Core',prompt:'A ranging pole may give an inaccurate depth reading mainly because…',choices:['its scale only shows centimetres.','the current pushes it off vertical, or it sinks into soft mud / catches on boulders.','it cannot be placed in water.','it measures slope instead of depth.'],answerIndex:1,explanation:'A current can push a pole away from vertical; soft mud or boulders can also affect its position. Keep it vertical and check that it is resting correctly before recording a safe reading.'},
  {id:'f-lim8',title:'Tool limitations · Q8',topic:'Fieldwork Measurement',level:'Stretch',prompt:'Which of the following is a common limitation of the clinometer?',choices:['It cannot read angles above 30 degrees.','Judgement of roundness is highly subjective.','It only works on flat ground.','Hand shake and inconsistent aim height cause human error, and it usually needs two people.'],answerIndex:3,explanation:'Hand movement and inconsistent aiming height can introduce human error. The method commonly uses two people: one holds a vertical pole and one takes the clinometer reading.'},
  {id:'f-lim9',title:'Tool limitations · Q9',topic:'Fieldwork Measurement',level:'Core',prompt:'What is a limitation of using a roundness chart to classify pebbles?',choices:['The result depends on the observer’s judgement, so scores may differ between students.','It cannot classify rounded stones.','It measures only the longest axis.','It works only on river sand.'],answerIndex:0,explanation:'Roundness is judged by comparing a pebble with chart categories, so different observers may choose different scores. Use the same chart and clear criteria to improve consistency.'},
  {id:'f-lim10',title:'Tool limitations · Q10',topic:'Fieldwork Measurement',level:'Core',prompt:'Why are float-method speed readings often less reliable?',choices:['Floats are too heavy to move.','Wind, surface debris and eddies affect the float’s movement and timing.','A stopwatch cannot record seconds.','The river always flows at the same speed.'],answerIndex:1,explanation:'Wind, floating debris and eddies can change a float’s path and travel time. A float estimates surface speed only, not cross-section-average velocity or discharge.'},
  {id:'d-q01-float',title:'Float method reliability',topic:'Sampling deviation/instrument comparison',level:'Core',prompt:'A group uses a float and stopwatch to measure river velocity. The readings vary a lot. Which statement best explains the problem?',choices:['The float method has low reliability','The float method has high validity','The data is very reliable','The conclusion is definitely valid'],answerIndex:0,explanation:'Readings that vary a lot are not consistent when repeated. This indicates low reliability, although validity is a separate question.'},
  {id:'d-q02-convenience',title:'Convenience sampling bias',topic:'Sampling deviation/instrument comparison',level:'Core',prompt:'Students only pick easy‑to‑reach pebbles for sediment study. What is this bias called?',choices:['Random sampling','Convenience sampling','Systematic sampling','Stratified sampling'],answerIndex:1,explanation:'Convenience sampling selects the easiest items or sites to reach. That choice can over-represent accessible locations and create bias.'},
  {id:'d-q03-reliability-validity',title:'Reliability and validity',topic:'Sampling deviation/instrument comparison',level:'Core',prompt:'“If we take many repeated readings, our result must be valid.” This statement is',choices:['Correct, more readings guarantee validity','Wrong, many repeated biased data can still be unreliable','Wrong, repetition improves reliability but not automatically validity','Correct, reliability and validity are the same'],answerIndex:2,explanation:'Repeated readings can improve consistency (reliability), but they do not automatically make the sample or method valid.'},
  {id:'d-q04-flowmeter-depth',title:'Flowmeter depth position',topic:'Sampling deviation/instrument comparison',level:'Stretch',prompt:'Why is a flowmeter placed at 0.6 depth preferred over a float?',choices:['It measures surface velocity only','It avoids most bed friction and surface disturbance','It can classify pebble roundness','It eliminates all human error'],answerIndex:1,explanation:'A flowmeter reading at about 0.6 of the water depth is used to estimate mean velocity in a vertical and is less affected by surface and bed effects than a surface float. It does not remove every source of error.'},
  {id:'d-q05-colour-chart',title:'Colour-chart judgement',topic:'Sampling deviation/instrument comparison',level:'Foundation',prompt:'Two students look at the same colour chart for dissolved oxygen and record different values. This problem is mainly',choices:['Instrument broken','Subjective judgement','Sampling bias','The river changes its water instantly'],answerIndex:1,explanation:'Different colour matches by observers reflect subjective judgement. Follow the kit instructions, use the colour chart consistently and record the reading promptly.'},
  {id:'d-q06-beach-validity',title:'Representing the whole beach',topic:'Sampling deviation/instrument comparison',level:'Stretch',prompt:'Students measure beach gradient only on smooth sand. Their data may have good reliability but poor validity. What does it mean?',choices:['Readings are consistent but cannot truly represent the whole beach','Readings are inconsistent but represent the whole beach','Readings are consistent and fully represent the whole beach','Readings are inconsistent and useless'],answerIndex:0,explanation:'Consistent readings can be reliable, but measuring only smooth sand does not represent the full range of beach conditions, so the result may lack validity.'},
  {id:'d-q07-pebble-roundness',title:'Pebble roundness factors',topic:'Sampling deviation/instrument comparison',level:'Core',prompt:'Pebbles found at a site are round. We cannot immediately conclude long transport distance because',choices:['Roundness is never related to transport','Rock hardness and flow energy also affect roundness','Round pebbles always travel a short distance','We must use a ranging pole to check roundness'],answerIndex:1,explanation:'Roundness is influenced by rock hardness and flow energy as well as transport distance, so roundness alone cannot establish distance.'},
  {id:'d-q08-reliability-definition',title:'Define reliability',topic:'Sampling deviation/instrument comparison',level:'Foundation',prompt:'Which of the following best describes reliability?',choices:['The method measures what it intends to measure','Results can be repeated consistently','No sampling bias exists','All variables are fully controlled'],answerIndex:1,explanation:'Reliability means results are consistent when the method is repeated under comparable conditions.'},
  {id:'d-q09-validity-definition',title:'Define validity',topic:'Sampling deviation/instrument comparison',level:'Foundation',prompt:'Which of the following best describes validity?',choices:['Results are always the same no matter who takes the reading','The measurement truly reflects what we want to investigate','Many repeated readings are taken','We always use expensive instruments'],answerIndex:1,explanation:'Validity means the data genuinely measures or represents what the investigation aims to study.'},
  {id:'d-q10-oxygen-timing',title:'Dissolved oxygen timing',topic:'Sampling deviation/instrument comparison',level:'Core',prompt:'Students compare dissolved oxygen at two sites but test at different times of day. Their comparison lacks validity mainly because',choices:['Light and temperature change dissolved oxygen','The clinometer cannot measure oxygen','They use too many pebbles','Trundle wheel causes error'],answerIndex:0,explanation:'Dissolved oxygen can change with light and temperature. Testing at different times introduces a time-of-day difference, weakening a fair comparison.'}
];

const TOPIC_NAMES = ['Sampling Methods','Fieldwork Measurement','Sampling deviation/instrument comparison'];
const FINAL_TEST_TOPIC = 'Final Test';
const ALLOWED_TOPICS = new Set(TOPIC_NAMES);
const displayTopicName = topic => topic === 'Mixed Review' ? FINAL_TEST_TOPIC : topic;
const ATTEMPTS_KEY = 'fieldnotes.fbq.attempts.v1';
const LEARNER_KEY = 'fieldnotes.fbq.learner.v1';
const $ = (selector, root=document) => root.querySelector(selector);
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

let questions = [];
let activeQuestions = [];
let activeTopic = 'Sampling Methods';
let activeMode = 'practice';
let quizIndex = 0;
let selectedAnswer = null;
let quizAnswers = [];
let isChecked = false;
let quizFinished = false;
let toastTimer;

function showToast(message){
  const toast = $('#toast');
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2800);
}

function parseQuestionRows(rows){
  return (Array.isArray(rows) ? rows : []).map(question => ({
    ...question,
    choices: Array.isArray(question.choices) ? question.choices : JSON.parse(question.choices || question.choices_json || '[]'),
    answerIndex: Number(question.answerIndex ?? question.answer_index)
  })).filter(question => ALLOWED_TOPICS.has(question.topic) && question.choices.length === 4 && Number.isInteger(question.answerIndex));
}

function updateQuizCount(){
  const selector = $('#quiz-topic');
  const indicator = $('#quiz-question-count');
  if (!selector || !indicator) return;
  for (const option of selector.options) {
    const count = option.value === FINAL_TEST_TOPIC
      ? questions.length
      : questions.filter(question => question.topic === option.value).length;
    option.textContent = `${option.value} · ${count} ${count === 1 ? 'question' : 'questions'}`;
  }
  document.querySelectorAll('[data-topic-question-count]').forEach(badge => {
    const count = questions.filter(question => question.topic === badge.dataset.topicQuestionCount).length;
    badge.textContent = `${count} ${count === 1 ? 'question' : 'questions'}`;
  });
  const selectedCount = selector.value === FINAL_TEST_TOPIC
    ? questions.length
    : questions.filter(question => question.topic === selector.value).length;
  indicator.textContent = `${selectedCount} ${selectedCount === 1 ? 'question' : 'questions'}`;
}

async function loadQuestions(){
  if (window.FIELDNOTES_PREVIEW || window.FIELDNOTES_GITHUB_PAGES) {
    questions = DEMO_QUESTIONS.map(question => ({...question, choices:[...question.choices]}));
  } else {
    try {
      const response = await fetch('/api/questions', {headers:{Accept:'application/json'}});
      if (!response.ok) throw new Error('The question API is not available.');
      const liveQuestions = parseQuestionRows(await response.json());
      // Do not let an old deployed plate-tectonics bank replace the new revision content.
      questions = liveQuestions.length ? liveQuestions : DEMO_QUESTIONS.map(question => ({...question, choices:[...question.choices]}));
    } catch {
      questions = DEMO_QUESTIONS.map(question => ({...question, choices:[...question.choices]}));
    }
  }
  updateQuizCount();
}

function getAttempts(){
  if (window.FIELDNOTES_PREVIEW) return [];
  try {
    const stored = JSON.parse(localStorage.getItem(ATTEMPTS_KEY) || '[]');
    return Array.isArray(stored) ? stored.filter(item => item && Number.isFinite(Number(item.percent)) && item.createdAt) : [];
  } catch { return []; }
}
function saveAttempts(items){
  if (window.FIELDNOTES_PREVIEW) return false;
  try { localStorage.setItem(ATTEMPTS_KEY, JSON.stringify(items.slice(0,80))); return true; }
  catch { return false; }
}
function getLearnerId(){
  try {
    let id = localStorage.getItem(LEARNER_KEY);
    if (!id) {
      id = globalThis.crypto?.randomUUID?.() || `local-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      localStorage.setItem(LEARNER_KEY, id);
    }
    return id;
  } catch { return `local-${Date.now()}`; }
}
async function syncAttemptToBackend(attempt){
  if (window.FIELDNOTES_PREVIEW || window.FIELDNOTES_GITHUB_PAGES) return;
  try {
    await fetch('/api/progress', {
      method:'POST',
      headers:{'Content-Type':'application/json','Accept':'application/json'},
      body:JSON.stringify({learnerId:getLearnerId(),attempt})
    });
  } catch { /* Browser history remains available if the optional D1 backend is not configured. */ }
}
function startQuiz(){
  const requested = $('#quiz-topic').value;
  activeTopic = requested;
  activeMode = $('.rev-mode-button.is-selected')?.dataset.mode || 'practice';
  activeQuestions = questions.filter(question => requested === FINAL_TEST_TOPIC || question.topic === requested);
  if (!activeQuestions.length) {
    showToast('Questions for this test are not available yet.');
    return;
  }
  quizIndex = 0;
  selectedAnswer = null;
  quizAnswers = Array(activeQuestions.length).fill(null);
  isChecked = false;
  quizFinished = false;
  $('#quiz-start').hidden = true;
  $('#quiz-active').hidden = false;
  renderQuestion();
  $('#practice').scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});
}
function renderQuestion(){
  const active = $('#quiz-active');
  const question = activeQuestions[quizIndex];
  if (!question) return;
  selectedAnswer = quizAnswers[quizIndex];
  isChecked = false;
  const progressValue = Math.round(((quizIndex + 1) / activeQuestions.length) * 100);
  const last = quizIndex === activeQuestions.length - 1;
  const nextLabel = activeMode === 'practice'
    ? (last ? 'See score and review' : 'Next question')
    : (last ? 'Finish and mark test' : 'Save answer & continue');
  active.innerHTML = `
    <div class="quiz-progress-line"><span>${escapeHTML(activeTopic === 'Mixed Review' ? 'MIXED REVIEW' : activeTopic).toUpperCase()}</span><span>QUESTION ${quizIndex + 1} / ${activeQuestions.length}</span></div>
    <div class="quiz-progress" role="progressbar" aria-label="Test progress" aria-valuemin="0" aria-valuemax="${activeQuestions.length}" aria-valuenow="${quizIndex + 1}"><span style="width:${progressValue}%"></span></div>
    <h3 class="quiz-question" id="quiz-question" tabindex="-1">${escapeHTML(question.prompt)}</h3>
    <div class="quiz-options" role="group" aria-labelledby="quiz-question">${question.choices.map((choice,index)=>`<button class="quiz-option${selectedAnswer===index?' is-selected':''}" type="button" data-answer="${index}" aria-pressed="${selectedAnswer===index?'true':'false'}"><span class="option-letter" aria-hidden="true">${String.fromCharCode(65+index)}</span><span>${escapeHTML(choice)}</span></button>`).join('')}</div>
    <div id="answer-feedback" aria-live="polite"></div>
    <div class="quiz-controls"><button class="text-link" type="button" data-exit>← Choose another test</button><button class="button button-dark" type="button" data-continue ${selectedAnswer===null?'disabled':''}>${nextLabel} <span aria-hidden="true">→</span></button></div>
    <p class="rev-answer-hint">${activeMode==='practice'?'You will see an explanation after each answer.':'Your result and answer explanations appear after you finish.'}</p>`;
  active.querySelectorAll('[data-answer]').forEach(button => button.addEventListener('click', () => {
    if (activeMode === 'practice' && isChecked) return;
    selectedAnswer = Number(button.dataset.answer);
    quizAnswers[quizIndex] = selectedAnswer;
    active.querySelectorAll('[data-answer]').forEach(option => {
      const chosen = option === button;
      option.classList.toggle('is-selected', chosen);
      option.setAttribute('aria-pressed', String(chosen));
    });
    active.querySelector('[data-continue]').disabled = false;
    if (activeMode === 'practice') revealPracticeAnswer();
  }));
  active.querySelector('[data-continue]').addEventListener('click', continueQuiz);
  active.querySelector('[data-exit]').addEventListener('click', resetQuiz);
  if (quizIndex > 0) $('#quiz-question').focus({preventScroll:true});
}
function continueQuiz(){
  if (activeMode === 'practice' && (selectedAnswer === null || !isChecked)) return;
  quizIndex++;
  if (quizIndex >= activeQuestions.length) { renderResult(); return; }
  renderQuestion();
}
function revealPracticeAnswer(){
  const question = activeQuestions[quizIndex];
  const correct = selectedAnswer === question.answerIndex;
  isChecked = true;
  if (correct) quizAnswers[quizIndex] = selectedAnswer;
  const active = $('#quiz-active');
  active.querySelectorAll('[data-answer]').forEach(button => {
    const answer = Number(button.dataset.answer);
    button.disabled = true;
    if (answer === question.answerIndex) button.classList.add('correct');
    else if (answer === selectedAnswer) button.classList.add('incorrect');
  });
  const feedback = $('#answer-feedback');
  feedback.className = `answer-feedback${correct?'':' is-incorrect'}`;
  feedback.innerHTML = `<strong>${correct?'That is right.':'Not quite — keep going.'}</strong> ${escapeHTML(question.explanation)}`;
  const button = active.querySelector('[data-continue]');
  button.disabled = false;
  button.innerHTML = `${quizIndex===activeQuestions.length-1?'See score and review':'Next question'} <span aria-hidden="true">→</span>`;
  active.querySelector('.rev-answer-hint').textContent = 'Correct and incorrect answers are marked by both colour and text.';
}
function resetQuiz(){
  $('#quiz-active').hidden = true;
  $('#quiz-start').hidden = false;
  $('#practice').scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});
  $('#start-quiz').focus({preventScroll:true});
}
function renderTopicBreakdown(){
  const scores = TOPIC_NAMES.map(topic => {
    const items = activeQuestions.map((question,index) => ({question,index})).filter(item => item.question.topic === topic);
    const correct = items.reduce((sum,item) => sum + (quizAnswers[item.index] === item.question.answerIndex ? 1 : 0),0);
    return {topic,correct,total:items.length,percent:items.length ? Math.round(correct / items.length * 100) : 0};
  });
  const lowest = Math.min(...scores.map(item => item.percent));
  const weakest = scores.filter(item => item.percent === lowest);
  return `<section class="rev-topic-breakdown" aria-labelledby="topic-breakdown-title"><div class="rev-topic-breakdown-heading"><div><h4 id="topic-breakdown-title">Final Test: accuracy by topic</h4><p>Correct answers in each area.</p></div></div><div class="rev-topic-breakdown-list">${scores.map(item => `<div class="rev-topic-breakdown-row${item.percent === lowest ? ' is-weakest' : ''}"><div class="rev-topic-breakdown-head"><span class="rev-topic-name">${escapeHTML(item.topic)}${item.percent === lowest ? '<small class="rev-topic-weak-label">Lowest score</small>' : ''}</span><span class="rev-topic-score">${item.correct} of ${item.total} · ${item.percent}%</span></div><div class="rev-topic-progress" role="progressbar" aria-label="${escapeHTML(item.topic)} correct rate" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${item.percent}"><span style="width:${item.percent}%"></span></div></div>`).join('')}</div><p class="rev-topic-weakest"><strong>${weakest.length > 1 ? 'Lowest-scoring topics:' : 'Lowest-scoring topic:'}</strong> ${weakest.map(item => escapeHTML(item.topic)).join(', ')}. Review this area first.</p></section>`;
}
function renderResult(){
  if (quizFinished) return;
  quizFinished = true;
  const total = activeQuestions.length;
  const correct = activeQuestions.reduce((sum, question, index) => sum + (quizAnswers[index] === question.answerIndex ? 1 : 0), 0);
  const percent = Math.round((correct / total) * 100);
  const wrong = activeQuestions.map((question,index) => ({question,answer:quizAnswers[index]})).filter(item => item.answer !== item.question.answerIndex);
  const topicScores = TOPIC_NAMES.map(topic => {
    const group = activeQuestions.map((question,index)=>({question,index})).filter(item=>item.question.topic===topic);
    const topicCorrect = group.reduce((sum,item)=>sum+(quizAnswers[item.index]===item.question.answerIndex?1:0),0);
    return {topic,correct:topicCorrect,total:group.length,percent:group.length?Math.round(topicCorrect/group.length*100):0};
  }).filter(item=>item.total>0);
  const attempt = {topic:activeTopic,mode:activeMode,score:correct,total,percent,topicScores,createdAt:new Date().toISOString(),wrong:wrong.map(item=>({id:item.question.id,title:item.question.title,prompt:item.question.prompt,answer:item.answer===null?null:item.question.choices[item.answer],correct:item.question.choices[item.question.answerIndex],explanation:item.question.explanation}))};
  const attempts = getAttempts();
  attempts.unshift(attempt);
  const savedLocally = saveAttempts(attempts);
  syncAttemptToBackend(attempt);
  const wrongHtml = wrong.length ? `<section class="rev-wrong-review" aria-labelledby="wrong-review-title"><h4 id="wrong-review-title">Questions to review <span>${wrong.length}</span></h4><ol>${wrong.map(({question,answer})=>`<li><strong>${escapeHTML(question.prompt)}</strong><p class="rev-your-answer"><b>Your answer:</b> ${answer===null?'Not answered':escapeHTML(question.choices[answer])}</p><p class="rev-correct-answer"><b>Correct answer:</b> ${escapeHTML(question.choices[question.answerIndex])}</p><p>${escapeHTML(question.explanation)}</p></li>`).join('')}</ol></section>` : '<p class="rev-perfect-note">You got every question right. Keep practising with another test.</p>';
  const active = $('#quiz-active');
  active.innerHTML = `<div class="quiz-results" tabindex="-1" aria-live="polite"><div class="quiz-progress-line"><span>${escapeHTML(activeTopic==='Mixed Review'?'MIXED REVIEW':activeTopic).toUpperCase()}</span><span>RESULT</span></div><div class="rev-result-score"><div class="quiz-mark" aria-hidden="true"><span>${percent}%</span></div><div><span class="rev-result-kicker">${activeMode==='test'?'TEST MARKED':'PRACTICE COMPLETE'}</span><h3>Good work — keep building.</h3><p>You scored <strong>${correct} of ${total}</strong> questions${activeMode==='test'?' in your test':' in practice'}.</p></div></div><div class="rev-result-message">${percent>=80?'Strong work. Review any missed items to make the knowledge stick.':percent>=50?'You are building a good base. The review below shows the next ideas to practise.':'A first attempt is useful feedback. Read each explanation, then try the set again.'}</div>${wrongHtml}<div class="quiz-controls"><button class="text-link" type="button" data-exit>← Choose another test</button><button class="button button-dark" type="button" data-retry>Try this set again <span aria-hidden="true">↻</span></button></div><p class="rev-result-saved">${savedLocally?'This result is saved in this browser. Use Weekly progress to compare tests.':'This result could not be saved in this browser. Check local storage settings, then try again.'}</p></div>`;
  if (window.FIELDNOTES_PREVIEW) {
    const savedNote = active.querySelector('.rev-result-saved');
    if (savedNote) savedNote.textContent = 'This static preview does not save progress or send email. The weekly report below is fictional example content.';
  }
  if (activeTopic === FINAL_TEST_TOPIC) active.querySelector('.rev-result-message')?.insertAdjacentHTML('afterend',renderTopicBreakdown());
  active.querySelector('[data-exit]').addEventListener('click',resetQuiz);
  active.querySelector('[data-retry]').addEventListener('click',startQuiz);
  active.querySelector('.quiz-results').focus({preventScroll:true});
  updateProgress();
}
function weekAttempts(){
  const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
  return getAttempts().filter(item => new Date(item.createdAt).getTime() >= cutoff).sort((a,b)=>new Date(a.createdAt)-new Date(b.createdAt));
}
function getWeeklySummary(){
  const items = weekAttempts();
  if (!items.length) return {items,delta:null,first:null,last:null};
  const first = items[0];
  const last = items[items.length - 1];
  return {items,first,last,delta:items.length>1?Number(last.percent)-Number(first.percent):null};
}
function updateProgress(){
  const {items,delta,first,last} = getWeeklySummary();
  const change = $('#weekly-change');
  const label = $('#weekly-change-label');
  const summary = $('#weekly-summary');
  const bar = $('#weekly-bar');
  const list = $('#recent-attempts');
  const preview = $('#weekly-email-preview');
  if (!change || !label || !summary || !list || !preview) return;
  if (!items.length) {
    change.textContent = '—';
    label.textContent = 'Complete two tests to see a change';
    summary.textContent = 'Your results will appear here after your first test.';
    bar.style.width = '0%';
    list.innerHTML = '<li class="rev-empty-recent">No completed tests yet.</li>';
    if (window.FIELDNOTES_PREVIEW) {
      preview.innerHTML = '<p><strong>Example only · fictional results</strong></p><p>Three practice quizzes in the rolling 7-day period:</p><ul><li>Sampling Methods: 8 of 9 · 89% (up 5 percentage points)</li><li>Fieldwork Measurement: 14 of 16 · 88% (up 8 percentage points)</li><li>Sampling deviation/instrument comparison: 7 of 10 · 70% (down 5 percentage points)</li></ul><p><strong>Overall accuracy:</strong> 83%, up 8 percentage points from the previous 7 days.</p><p><strong>Lowest-scoring topic:</strong> Sampling deviation/instrument comparison. Revisit reliability, validity and sampling bias.</p><small>No student record or personal information is used in this example.</small>';
    } else preview.textContent = 'Complete a test to see what your weekly report could say.';
  } else {
    change.textContent = delta === null ? '—' : `${delta>0?'+':''}${delta} pts`;
    label.textContent = delta === null ? 'One test saved this week' : 'Change from first to latest test';
    summary.textContent = delta === null
      ? `Your first result this week was ${first.percent}%. Complete another test to see how it changes.`
      : `You moved from ${first.percent}% to ${last.percent}% across ${items.length} completed tests this week.`;
    bar.style.width = `${Math.max(0,Math.min(100,Number(last.percent)))}%`;
    list.innerHTML = [...items].reverse().slice(0,5).map(item=>`<li><span><strong>${escapeHTML(displayTopicName(item.topic))}</strong><small>${new Date(item.createdAt).toLocaleDateString(undefined,{month:'short',day:'numeric'})} · ${escapeHTML(item.mode==='test'?'Test':'Practice')}</small></span><b>${item.score}/${item.total} <small>${item.percent}%</small></b></li>`).join('');
    const deltaText = delta===null ? 'There is not enough test history yet to calculate a change.' : delta>0 ? `Your score improved by ${delta} percentage points, from ${first.percent}% to ${last.percent}%.` : delta<0 ? `Your latest score was ${Math.abs(delta)} percentage points lower than your first result (${last.percent}% versus ${first.percent}%). Use the review list to choose what to revisit.` : `Your score stayed level at ${last.percent}% across your first and latest tests.`;
    const revisit = last?.wrong?.length ? ` The most recent test has ${last.wrong.length} question${last.wrong.length===1?'':'s'} to review.` : ' Your most recent test had no missed questions.';
    preview.textContent = `Your Geography revision this week: ${items.length} completed test${items.length===1?'':'s'}. ${deltaText}${revisit}`;
  }
}
function init(){
  const year = $('#year');
  if (year) year.textContent = new Date().getFullYear();
  const menu = $('.menu-toggle');
  if (menu) {
    menu.addEventListener('click',()=>{
      const nav = $('#mobile-nav');
      const open = menu.getAttribute('aria-expanded') === 'true';
      menu.setAttribute('aria-expanded',String(!open));
      menu.setAttribute('aria-label',open?'Open navigation':'Close navigation');
      nav.hidden = open;
    });
    $('#mobile-nav').querySelectorAll('a').forEach(link=>link.addEventListener('click',()=>{
      menu.setAttribute('aria-expanded','false');
      menu.setAttribute('aria-label','Open navigation');
      $('#mobile-nav').hidden = true;
    }));
  }
  $('.rev-mode-switch').querySelectorAll('[data-mode]').forEach(button=>button.addEventListener('click',()=>{
    $('.rev-mode-switch').querySelectorAll('[data-mode]').forEach(item=>{
      const chosen = item === button;
      item.classList.toggle('is-selected',chosen);
      item.setAttribute('aria-pressed',String(chosen));
    });
  }));
  $('#quiz-topic').addEventListener('change', updateQuizCount);
  $('#start-quiz').addEventListener('click',startQuiz);
  updateProgress();
  loadQuestions();
}
document.addEventListener('DOMContentLoaded',init);
