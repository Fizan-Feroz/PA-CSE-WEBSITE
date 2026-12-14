// In-House Academic RAG Engine & Hybrid Retrieval Pipeline
// Designed for Department of CSE, P.A. College of Engineering (PACE) Mangaluru
// Supports in-browser keyword-indexed retrieval and an optional self-hosted Ollama-compatible endpoint.

import { SUBJECT_CORPUS, INDEXED_CHUNKS, LAB_EXPERIMENTS, VTU_QUESTION_BANK } from '../data/academicCorpus';
import { canonicalCode } from '../data/vtuSchemes';

// Map the course the tutor was opened from to the code its notes are filed
// under: a 2025-scheme code resolves to the same subject's 2022 code.
export function resolveTutorCourse(course) {
  const code = typeof course === 'string' ? course : course?.code;
  return code ? canonicalCode(code) : 'ALL';
}

export const CHATBOT_MODES = [
  { id: 'all', label: 'Adaptive Tutor', icon: 'Sparkles', desc: 'Auto-detects intent across theory, code, and exam rubrics' },
  { id: 'exam', label: 'VTU Exam Solver', icon: 'FileText', desc: 'Formats answers strictly for 5, 8, or 10 marks with rubrics' },
  { id: 'code', label: 'Lab & Code Studio', icon: 'Code', desc: 'Provides full runnable C/Python programs with compiler flags' },
  { id: 'viva', label: 'Viva Voce Drill', icon: 'HelpCircle', desc: 'Rapid oral examination questions with direct, concise answers' }
];

// Stopwords for cleaner keyword token matching
const STOPWORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'in', 'on', 'at', 'to', 'for', 'of', 'with',
  'by', 'from', 'what', 'is', 'are', 'was', 'were', 'how', 'why', 'can', 'you',
  'explain', 'describe', 'write', 'give', 'me', 'tell', 'about', 'state', 'define'
]);

function tokenize(text) {
  if (!text) return [];
  return text
    .toLowerCase()
    .replace(/[^a-z0-9_\-+]/g, ' ')
    .split(/\s+/)
    .filter(token => token.length > 1 && !STOPWORDS.has(token));
}

// Intent Classifier
export function classifyQueryIntent(query, forcedMode = 'all') {
  if (forcedMode !== 'all') return forcedMode;
  const q = query.toLowerCase();

  if (/lab|code|program|compile|gcc|implementation|algorithm in c|python program|source code/.test(q)) {
    return 'code';
  }
  if (/viva|oral|interview|quiz|frequently asked/.test(q)) {
    return 'viva';
  }
  if (/marks|\b(\d+)\s*m\b|exam|vtu question|previous year|\bpyq|solve this question|marking scheme|rubric/.test(q)) {
    return 'exam';
  }
  if (/syllabus|course outcomes|credits|textbook|modules|hours|faculty in charge/.test(q)) {
    return 'syllabus';
  }
  return 'concept';
}

// Extract targeted course code from query (e.g. "BCS401", "1BCS304", "DAA", "OS", "DBMS")
export function extractCourseFilter(query, activeFilter, courses = []) {
  if (activeFilter && activeFilter !== 'ALL') return activeFilter;
  const q = query.toUpperCase();

  // VTU CS codes of either scheme. Checked before the vault because "1BCS304"
  // (Operating Systems) contains "BCS304" (Data Structures).
  const schemeCode = q.match(/\b1?BCS\d{3}\b/);
  if (schemeCode) return canonicalCode(schemeCode[0]);

  // Check dynamic vault courses first (e.g. BCS304, BPOPS103, custom codes)
  for (const c of courses) {
    if (c?.code && q.includes(c.code.toUpperCase())) {
      return c.code;
    }
  }

  // Only subject names/abbreviations narrow the search. Generic words such as
  // "algorithm" or "network" appear across subjects (Banker's algorithm,
  // neural networks) and must not lock the query to one course.
  if (/\b(DAA|DESIGN (?:AND|&) ANALYSIS|ANALYSIS (?:AND|&) DESIGN)\b/.test(q)) return 'BCS401';
  if (/\b(OS|OPERATING SYSTEMS?)\b/.test(q)) return 'BCS303';
  if (/\b(CN|COMPUTER NETWORKS?)\b/.test(q)) return 'BCS502';
  if (/\b(DBMS|DATABASE|SQL)\b/.test(q)) return 'BCS403';
  if (/\b(ML|MACHINE LEARNING)\b/.test(q)) return 'BCS602';

  return null;
}

// Extract requested marks from student query (e.g., "for 8 marks", "10m").
// Returns null when the student did not ask for a mark value.
export function extractMarks(query) {
  const match = query.match(/(\d+)\s*(?:marks?\b|m\b)/i);
  if (match) {
    const marks = parseInt(match[1], 10);
    return Math.min(Math.max(marks, 2), 20);
  }
  return null;
}

// Words too generic to link a topic to a question or lab
const GENERIC_TOPIC_WORDS = new Set([
  'algorithm', 'algorithms', 'using', 'problem', 'with', 'and', 'the', 'for',
  'example', 'examples', 'suitable', 'program', 'explain', 'derive'
]);

function topicKeywords(text) {
  return new Set(tokenize(text).filter(t => t.length > 3 && !GENERIC_TOPIC_WORDS.has(t)));
}

function sharesKeyword(a, b) {
  const keysA = topicKeywords(a);
  return [...topicKeywords(b)].some(t => keysA.has(t));
}

function findQuestionForTopic(courseCode, topicText) {
  return VTU_QUESTION_BANK.find(qb => qb.courseCode === courseCode && sharesKeyword(qb.question, topicText)) || null;
}

function findChunkForQuestion(qb) {
  return INDEXED_CHUNKS.find(c => c.courseCode === qb.courseCode && sharesKeyword(c.topic, qb.question)) || null;
}

function findLabsForTopic(courseCode, topicText) {
  return LAB_EXPERIMENTS.filter(l => l.courseCode === courseCode && sharesKeyword(l.title, topicText));
}

// First sentence(s) of a chunk, used as a short spoken-style definition
function leadSentence(content) {
  const firstPara = String(content || '').split('\n').find(l => l.trim()) || '';
  const match = firstPara.match(/^(.+?[.!?])(\s|$)/);
  return (match ? match[1] : firstPara).trim();
}

// Short factual lines from a chunk (numbered steps, bullets, labelled facts)
function recallPoints(content, limit = 5) {
  return String(content || '')
    .split('\n')
    .map(l => l.trim())
    .filter(l => /^(\d+\.|-)\s+\S/.test(l) || /^(Limitation|Complexity|Time Complexity|Space Complexity|Interpretation)\b/i.test(l))
    .filter(l => !l.endsWith(':') && l.length < 220)
    .map(l => l.replace(/^(\d+\.|-)\s+/, ''))
    .slice(0, limit);
}

// Marking scheme: use the question bank's model answer key when one exists,
// otherwise a proportional split that suits any subject.
function buildMarkingScheme(marks, qb) {
  if (qb?.modelAnswerKey?.length) {
    const note = qb.marks !== marks
      ? `\n\n*This key is for the ${qb.marks}-mark version of the question; scale each part to ${marks} marks.*`
      : '';
    return `${qb.modelAnswerKey.map(k => `- ${k.replace(/^\d+\.\s*/, '')}`).join('\n')}${note}`;
  }
  if (marks <= 3) {
    return `| Assessment Component | Weightage |
| :--- | :--- |
| Precise definition and one key point | ${marks} Marks |`;
  }
  const definition = Math.max(1, Math.round(marks * 0.25));
  const illustration = Math.max(1, Math.round(marks * 0.25));
  const core = marks - definition - illustration;
  return `| Assessment Component | Weightage |
| :--- | :--- |
| Definition and context | ${definition} Marks |
| Core explanation, steps or derivation | ${core} Marks |
| Example, diagram or worked illustration | ${illustration} Marks |`;
}

// Hybrid Keyword & Semantic Overlap Retrieval
export function retrieveRelevantKnowledge(query, options = {}) {
  const { courseFilter = null, intent = 'concept', courses = [] } = options;
  const queryTokens = tokenize(query);
  const qLower = query.toLowerCase();

  const targetCourse = courseFilter || extractCourseFilter(query, null, courses);

  const scoredResults = [];

  // 1. Search in Indexed Knowledge Chunks
  INDEXED_CHUNKS.forEach(chunk => {
    if (targetCourse && chunk.courseCode !== targetCourse) return;

    let score = 0;
    const contentLower = chunk.content.toLowerCase();
    const topicLower = chunk.topic.toLowerCase();
    const headerLower = chunk.contextHeader.toLowerCase();

    // Exact topic match
    if (topicLower.includes(qLower) || qLower.includes(topicLower)) {
      score += 120;
    }

    // Token frequency & tag matching
    queryTokens.forEach(token => {
      if (chunk.courseCode.toLowerCase().includes(token)) score += 50;
      if (topicLower.includes(token)) score += 35;
      if (chunk.tags.some(t => t.includes(token))) score += 25;
      if (headerLower.includes(token)) score += 15;
      if (contentLower.includes(token)) score += 8;
    });

    if (intent === 'exam' && chunk.examRelevance) {
      score += 20;
    }

    if (score > 10) {
      scoredResults.push({
        type: 'chunk',
        item: chunk,
        score,
        confidence: Math.min(0.98, Math.max(0.5, score / 150))
      });
    }
  });

  // 2. Search in Lab Experiments if intent is code or query mentions lab
  LAB_EXPERIMENTS.forEach(lab => {
    if (targetCourse && lab.courseCode !== targetCourse) return;

    let score = (intent === 'code' ? 40 : 0);
    const labTitleLower = lab.title.toLowerCase();
    const codeLower = lab.sourceCode.toLowerCase();

    queryTokens.forEach(token => {
      if (lab.courseCode.toLowerCase().includes(token)) score += 40;
      if (labTitleLower.includes(token)) score += 30;
      if (codeLower.includes(token)) score += 6;
      if (lab.vivaQuestions.some(v => v.q.toLowerCase().includes(token))) score += 15;
    });

    if (score > 15) {
      scoredResults.push({
        type: 'lab',
        item: lab,
        score,
        confidence: Math.min(0.98, Math.max(0.5, score / 140))
      });
    }
  });

  // 3. Search in VTU Question Bank
  VTU_QUESTION_BANK.forEach(qb => {
    if (targetCourse && qb.courseCode !== targetCourse) return;

    let score = (intent === 'exam' ? 30 : 0);
    const qbLower = qb.question.toLowerCase();

    queryTokens.forEach(token => {
      if (qb.courseCode.toLowerCase().includes(token)) score += 40;
      if (qbLower.includes(token)) score += 25;
    });

    if (score > 15) {
      scoredResults.push({
        type: 'question_bank',
        item: qb,
        score,
        confidence: Math.min(0.98, Math.max(0.5, score / 120))
      });
    }
  });

  // 4. Search in Dynamic Course Materials Vault (cseData.js + faculty-added courses)
  courses.forEach(course => {
    if (targetCourse && course.code !== targetCourse) return;

    const courseTitleLower = String(course.title || '').toLowerCase();
    const courseCodeLower = String(course.code || '').toLowerCase();
    const topicsText = (course.topics || []).join(' ').toLowerCase();

    (course.materials || []).forEach(mat => {
      let score = 0;
      const matTitleLower = String(mat.title || '').toLowerCase();
      const matContentLower = String(mat.content || '').toLowerCase();
      const matTypeLower = String(mat.type || '').toLowerCase();

      if (intent === 'code' && matTypeLower.includes('lab')) score += 35;
      if (intent === 'exam' && matTypeLower.includes('pyq')) score += 35;
      if (intent === 'syllabus' && matTypeLower.includes('syllabus')) score += 35;

      if (courseCodeLower && qLower.includes(courseCodeLower)) score += 60;
      if (matTitleLower && (matTitleLower.includes(qLower) || qLower.includes(matTitleLower))) score += 70;

      queryTokens.forEach(token => {
        if (courseCodeLower.includes(token)) score += 45;
        if (courseTitleLower.includes(token)) score += 25;
        if (topicsText.includes(token)) score += 20;
        if (matTitleLower.includes(token)) score += 25;
        if (matContentLower.includes(token)) score += 10;
      });

      if (score > 18) {
        scoredResults.push({
          type: 'vault_material',
          item: {
            courseCode: course.code,
            courseTitle: course.title,
            semester: course.semester,
            scheme: course.scheme || 'VTU 2022 Scheme',
            credits: course.credits,
            topics: course.topics || [],
            material: mat
          },
          score,
          confidence: Math.min(0.97, Math.max(0.5, score / 130))
        });
      }
    });
  });

  // Sort by hybrid score descending
  scoredResults.sort((a, b) => b.score - a.score);
  return scoredResults.slice(0, 5);
}

// Generate Institutional Response
function buildPromptContext(searchResults) {
  return searchResults.map(r => {
    if (r.type === 'chunk') return `${r.item.contextHeader}\n${r.item.content}`;
    if (r.type === 'lab') return `[LAB ${r.item.labNumber}: ${r.item.title}]\n${r.item.sourceCode}`;
    if (r.type === 'vault_material') {
      const mat = r.item.material || {};
      return `[COURSE MATERIAL ${r.item.courseCode}: ${mat.title || 'Study guide'}]\n${mat.content || mat.url || 'No attached content.'}`;
    }
    return `[EXAM QUESTION]: ${r.item.question}\nAnswer Scheme: ${(r.item.modelAnswerKey || []).join('\n')}`;
  }).join('\n\n---\n\n');
}

function buildCitations(searchResults) {
  return searchResults.map(r => ({
    title: r.item.topic || r.item.title || r.item.question,
    source: r.item.source || r.item.courseCode,
    courseCode: r.item.courseCode,
    confidence: r.confidence
  }));
}

export async function generateAcademicResponse({
  query,
  activeCourse = 'ALL',
  mode = 'all',
  courses = [],
  studentProfile = null,
  endpointConfig = { useLocalLLM: false, url: 'http://localhost:11434/api/generate' }
}) {
  const intent = classifyQueryIntent(query, mode);
  const targetCourse = extractCourseFilter(query, activeCourse, courses);
  const requestedMarks = extractMarks(query);

  const searchResults = retrieveRelevantKnowledge(query, {
    courseFilter: targetCourse,
    intent,
    courses
  });

  let endpointNote = '';

  // Optional self-hosted model: send the retrieved context to the student's endpoint
  if (endpointConfig.useLocalLLM && endpointConfig.url) {
    try {
      const promptContext = buildPromptContext(searchResults);

      const systemPrompt = `You are the PACE CSE Academic Bot (P.A. College of Engineering Mangaluru). 
You assist engineering students using VTU autonomous course material.
Answer truthfully based ONLY on the provided institutional context. 
${requestedMarks ? `The student asked for a ${requestedMarks}-mark answer: structure it to that length and include a marking scheme.` : 'Match the answer length to the question.'}
If the context does not cover the question, say so instead of guessing.
Use Markdown formatting and LaTeX for formulas.`;

      const model = endpointConfig.model || 'qwen2.5:14b';
      const response = await fetch(endpointConfig.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          prompt: `${systemPrompt}\n\n[CONTEXT]:\n${promptContext}\n\n[STUDENT QUERY]: ${query}`,
          stream: false
        })
      });

      if (!response.ok) {
        endpointNote = `Your endpoint returned HTTP ${response.status} (is the model "${model}" pulled?), so this answer comes from the in-site index.`;
      }
      const data = response.ok ? await response.json() : null;
      if (response.ok && typeof data?.response !== 'string') {
        endpointNote = 'Your endpoint replied in an unexpected format (expected Ollama /api/generate), so this answer comes from the in-site index.';
      }
      if (typeof data?.response === 'string') {
        return {
          text: data.response,
          intent,
          citations: buildCitations(searchResults),
          mode: 'self-hosted-model',
          confidence: searchResults[0]?.confidence ?? 0.5
        };
      }
    } catch {
      endpointNote = `Could not reach your endpoint at ${endpointConfig.url} (check that it is running and allows this site's origin), so this answer comes from the in-site index.`;
    }
  } else {
    // Cloud Gemini student endpoint (Vercel /api/student-chat or local server); falls back to index if unavailable.
    try {
      const response = await fetch('/api/student-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query,
          course: targetCourse,
          marks: requestedMarks,
          usn: studentProfile?.usn || '',
          semester: studentProfile?.semester || null,
          scheme: studentProfile?.scheme || '',
          context: buildPromptContext(searchResults)
        })
      });
      if (response.ok) {
        const data = await response.json();
        if (typeof data?.reply === 'string' && data.reply.trim()) {
          return {
            text: data.reply,
            intent,
            citations: buildCitations(searchResults),
            mode: data.provider === 'local' ? 'local-api' : 'gemini-api',
            confidence: searchResults[0]?.confidence ?? 0.75
          };
        }
      } else {
        const errData = await response.json().catch(() => null);
        const detail = errData?.error ? `: ${errData.error}` : '';
        endpointNote = `AI assistant unavailable (HTTP ${response.status}${detail}), so this answer comes from the in-site index.`;
      }
    } catch {
      // Quietly fall back to the built-in index when the API isn't running or reachable.
    }
  }

  const result = answerFromIndex({ query, intent, targetCourse, requestedMarks, searchResults, courses });
  if (endpointNote) {
    result.text = `> ${endpointNote}\n\n${result.text}`;
  }
  return result;
}

// Standalone deterministic answer built from the in-site index
function answerFromIndex({ query, intent, targetCourse, requestedMarks, searchResults, courses }) {
  if (searchResults.length === 0) {
    // Check if query is about a course overview
    const courseMatch = SUBJECT_CORPUS.find(c => 
      c.courseCode === targetCourse || 
      query.toLowerCase().includes(c.title.toLowerCase()) ||
      query.toLowerCase().includes(c.shortTitle.toLowerCase())
    );

    if (courseMatch) {
      return formatCourseOverview(courseMatch, intent);
    }

    const vaultCourseMatch = courses.find(c =>
      c.code === targetCourse ||
      query.toLowerCase().includes(String(c.title || '').toLowerCase()) ||
      query.toLowerCase().includes(String(c.code || '').toLowerCase())
    );

    if (vaultCourseMatch) {
      return formatVaultCourseOverview(vaultCourseMatch, intent);
    }

    return {
      text: `### Department Academic Repository Query
${targetCourse ? `\nThere are no notes for **${targetCourse}** on this site that answer this yet.\n` : ''}
No direct syllabus match was found in the indexed repository for: **"${query}"**.

**Recommended Actions:**
- Specify a Course Code (e.g., **BCS401** for Algorithms, **BCS303** for Operating Systems, **BCS403** for DBMS, **BCS602** for ML).
- Inquire about a core topic: *Dijkstra's Algorithm, Master Theorem, Banker's Algorithm, Normalization (3NF vs BCNF), Backpropagation, or POSIX fork()*.
- Request an exam format: *"Explain Dijkstra for 8 marks"* or *"Lab 4 program in C"*.`,
      intent,
      citations: [],
      mode: 'in-house-indexed',
      confidence: 0.3
    };
  }

  const topResult = searchResults[0];

  // Format response based on intent and retrieved knowledge
  let formattedText = '';
  const citations = searchResults.map(r => ({
    title: r.item.topic || r.item.title || r.item.question || r.item.material?.title,
    source: r.item.source || r.item.frequency || `PACE CSE ${r.item.courseCode} Repository`,
    courseCode: r.item.courseCode,
    module: r.item.module || 'Lab / Practical',
    confidence: Math.round(r.confidence * 100)
  }));

  if (topResult.type === 'vault_material') {
    const vm = topResult.item;
    const mat = vm.material;
    const body = mat.content
      ? mat.content
      : mat.url
        ? `External resource attached: [Open ${mat.title}](${mat.url})`
        : `Course material registered under **${vm.courseCode}**.`;

    formattedText = `## 📚 ${vm.courseCode}: ${vm.courseTitle}
### **${mat.title}** (${mat.type})

> **Semester**: ${vm.semester} | **Scheme**: ${vm.scheme} | **Format**: ${mat.format || 'Study Guide'}

${body}

---
**Covered Topics**: ${(vm.topics || []).join(' · ') || 'See Course Materials Vault'}`;
  } else if (topResult.type === 'lab' && intent !== 'viva') {
    formattedText = formatLabAnswer(topResult.item);
  } else if (intent === 'viva') {
    formattedText = formatVivaDrill(topResult, searchResults);
  } else if (intent === 'exam' || requestedMarks !== null || topResult.type === 'question_bank') {
    formattedText = formatExamAnswer(topResult, requestedMarks);
  } else {
    formattedText = formatConceptAnswer(topResult.item);
  }

  return {
    text: formattedText,
    intent,
    citations,
    mode: 'in-house-indexed',
    confidence: topResult.confidence
  };
}

function formatLabAnswer(lab) {
  const outputBinary = lab.compilation?.split('-o ')[1]?.trim().split(/\s+/)[0];
  return `## 💻 ${lab.labTitle} — ${lab.labNumber}
### ${lab.title}

> **Course Code**: \`${lab.courseCode}\` | **Language**: \`${lab.language}\`

#### 1. Objective
${lab.objectives}

#### 2. Source Code
\`\`\`${lab.language.toLowerCase()}
${lab.sourceCode}
\`\`\`

#### 3. Compile & Run
\`\`\`bash
${lab.compilation}
${outputBinary ? `./${outputBinary}` : '# Add an -o <binary> flag to run the compiled output'}
\`\`\`

#### 4. Viva Questions
${lab.vivaQuestions.map((vq, idx) => `**Q${idx + 1}: ${vq.q}**
*Answer:* ${vq.a}\n`).join('\n')}`;
}

// Viva drill built only from material in the index: a definition, recall
// points from the notes, lab viva questions and the matching exam question.
function formatVivaDrill(topResult, searchResults) {
  const item = topResult.item;

  if (topResult.type === 'lab') {
    return `## ⚡ Viva Drill: ${item.title} (\`${item.courseCode}\`)

${item.vivaQuestions.map((vq, idx) => `**Q${idx + 1}: ${vq.q}**
*Answer:* ${vq.a}\n`).join('\n')}
> **Source**: ${item.labTitle} · ${item.labNumber}`;
  }

  const chunk = topResult.type === 'question_bank' ? findChunkForQuestion(item) : (topResult.type === 'chunk' ? item : null);
  const topic = chunk?.topic || item.question || item.material?.title || item.courseTitle;
  const courseCode = item.courseCode;
  const questions = [];

  if (chunk) {
    questions.push({ q: `What is ${chunk.topic}?`, a: leadSentence(chunk.content) });
  }

  const labs = findLabsForTopic(courseCode, topic);
  searchResults.filter(r => r.type === 'lab' && r.item.courseCode === courseCode).forEach(r => {
    if (!labs.includes(r.item)) labs.push(r.item);
  });
  labs.forEach(lab => lab.vivaQuestions.forEach(vq => questions.push(vq)));

  const qb = topResult.type === 'question_bank' ? item : findQuestionForTopic(courseCode, topic);
  const points = chunk ? recallPoints(chunk.content) : [];

  let text = `## ⚡ Viva Drill: ${topic} (\`${courseCode}\`)\n\n`;
  if (questions.length) {
    text += questions.slice(0, 5).map((vq, idx) => `**Q${idx + 1}: ${vq.q}**\n*Answer:* ${vq.a}\n`).join('\n');
  }
  if (points.length) {
    text += `\n#### Quick recall points\n${points.map(p => `- ${p}`).join('\n')}\n`;
  }
  if (qb) {
    text += `\n#### Examiners also ask\n- ${qb.question} (${qb.marks} marks, ${qb.frequency})\n`;
  } else if (chunk?.examRelevance?.standardQuestion) {
    text += `\n#### Examiners also ask\n- ${chunk.examRelevance.standardQuestion}\n`;
  }
  if (!questions.length && !points.length) {
    text += item.material?.content || 'The index has no viva material for this topic yet. Try the Adaptive Tutor mode for an explanation.';
  }
  return `${text}\n> **Source**: ${chunk?.source || item.source || `PACE CSE ${courseCode} notes`}`;
}

function formatExamAnswer(topResult, requestedMarks) {
  const item = topResult.item;
  const isQuestion = topResult.type === 'question_bank';
  const chunk = isQuestion ? findChunkForQuestion(item) : (topResult.type === 'chunk' ? item : null);
  const qb = isQuestion ? item : (chunk ? findQuestionForTopic(chunk.courseCode, chunk.topic) : null);
  const marks = requestedMarks ?? qb?.marks ?? chunk?.examRelevance?.marks ?? 8;
  const heading = isQuestion ? item.question : (chunk?.topic || item.material?.title || item.courseTitle);
  const courseTitle = chunk?.courseTitle || item.courseTitle || '';
  const module = chunk?.module || item.module;

  const body = chunk?.content
    || item.material?.content
    || (qb ? 'The index has no worked notes for this question yet; use the marking scheme above as the outline of your answer.' : 'No worked notes are indexed for this topic yet.');

  const trend = chunk?.examRelevance
    ? `\n> **Exam trend**: ${chunk.examRelevance.vtuFrequency}.\n> **Typical question**: "${chunk.examRelevance.standardQuestion}"`
    : (qb ? `\n> **Asked in**: ${qb.frequency}` : '');

  return `## 📝 Exam Answer [${marks} Marks]
### ${heading}

> **Course**: \`${item.courseCode}\` ${courseTitle}${module ? ` | **Module**: ${module}` : ''}
${chunk?.source ? `> **Reference**: *${chunk.source}*\n` : ''}
---

### Marking Scheme
${buildMarkingScheme(marks, qb)}

---

### Model Answer

${body}
${trend}`;
}

function formatConceptAnswer(item) {
  if (item.material) {
    return `## 📚 ${item.courseCode}: ${item.courseTitle}\n### ${item.material.title}\n\n${item.material.content || 'See the Course Materials Vault.'}`;
  }
  const standardQuestion = item.examRelevance?.standardQuestion;
  return `## 📘 ${item.topic} (\`${item.courseCode}\`)

> **Module ${item.module}**: ${item.moduleTitle || ''}
> **Reference**: *${item.source}*

${item.content}
${standardQuestion ? `
---

### For the exam
- **Typical question**: ${standardQuestion}
- Ask for a mark value (e.g. "for 8 marks") to get a structured answer with a marking scheme.` : ''}`;
}

function formatCourseOverview(course, intent) {
  return {
    text: `## 📚 ${course.courseCode}: ${course.title}
> **Semester**: ${course.semester} | **Credits**: ${course.credits}  
> **Faculty In-Charge**: **${course.facultyInCharge}**  

### **Prescribed Textbooks**
${course.prescribedTextbooks.map(tb => `- **${tb.title}** by *${tb.authors}* (${tb.edition})`).join('\n')}

### **Module Syllabus Breakdown**
${course.modules.map(m => `#### **Module ${m.index}: ${m.title}** (${m.hours} Hours)
${m.topics.map(t => `  - ${t}`).join('\n')}`).join('\n\n')}

---
*Tip: Ask the bot for any specific topic above (e.g. "Explain Module 2 Dijkstra for 8 marks" or "Show lab program for process management").*`,
    intent,
    citations: [{
      title: `${course.courseCode} Syllabus Notes`,
      source: 'PACE CSE Academic Regulations & Syllabus Manual',
      courseCode: course.courseCode,
      module: 'All Modules',
      confidence: 100
    }],
    mode: 'in-house-indexed',
    confidence: 1.0
  };
}

function formatVaultCourseOverview(course, intent) {
  return {
    text: `## 📚 ${course.code}: ${course.title}
> **Semester**: ${course.semester} | **Scheme**: ${course.scheme || 'VTU 2022 Scheme'} | **Credits**: ${course.credits || 3}  

### **Key Topics**
${(course.topics || []).map(t => `- ${t}`).join('\n') || '- Core VTU Syllabus Topics'}

### **Available Course Materials (${(course.materials || []).length})**
${(course.materials || []).map(m => `- **${m.type}**: ${m.title}${m.url ? ` ([Link](${m.url}))` : ''}`).join('\n') || '- No materials attached yet'}

---
*Tip: Ask about any topic or lab manual for \`${course.code}\`, or open it in the Course Materials Vault.*`,
    intent,
    citations: [{
      title: `${course.code} Course Materials Vault`,
      source: 'PACE CSE Course Materials Vault',
      courseCode: course.code,
      module: course.semester,
      confidence: 100
    }],
    mode: 'in-house-indexed',
    confidence: 1.0
  };
}
