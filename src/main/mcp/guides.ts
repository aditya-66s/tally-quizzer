import { LATEX_RULE } from '../../shared/latex'
import { CSV_QUOTING_RULE, EXAM_RULES, FULL_COLUMNS, FULL_EXAMPLE, FULL_EXAMPLE_SVG, FULL_HEADER, SVG_RULE } from '../../shared/prompts'

/** The guides Claude reads before writing a quiz through Tally's MCP server. */

export const QUIZ_FORMAT_GUIDE = `# Tally quiz format (for create_quiz)

Each question is one of three types.

single: exactly one correct option.
multi: one or more correct options; the student must choose all of them.
written: the student answers in their own words and is marked against a mark scheme.

Multiple-choice rules (single and multi)
- options: exactly five distinct, plausible options, in order A to E. Don't prefix them with letters.
- correct: the correct letters, e.g. ["B"] or ["A","C","E"]. Vary which letters are correct.
- Never use "all of the above" or "none of the above".
- marks: 1 for recall; more for multi-step or multi-answer questions.

Written rules
- Ask for explanation, comparison, application or reasoning, answerable in 2 to 6 sentences.
- mark_scheme: 1 to 6 independent points, each naming one specific, checkable idea, with its marks, e.g. {"point": "Inhibitor binds the active site, competing with substrate", "marks": 1}. Add "(accept: ...)" for acceptable alternative wording.
- model_answer: a full-mark answer that earns every point.
- marks equals the total of the mark scheme.

For every question
- topic: a short subtopic name, used consistently across the quiz.
- explanation: why the answer is right and the common misconception.
- source: the material's label exactly as list_materials gives it, then the page or slide from the [Page N] or [Slide N] marks in its text, e.g. "Week 3 slides, p. 12" or "Lecture 4, slide 8". Tally then links the question to that page. Don't use read_material's page number, which counts chunks of text, not pages. For a question not from a material, write where it is from, e.g. "Past paper 2023 Q5".
- ${LATEX_RULE}

When writing from the student's materials, the materials are the source of truth: don't add facts, numbers or definitions from outside them, and use their definitions where they differ from other sources.`

export const QUIZ_CSV_GUIDE = `# Tally quiz CSV (for create_quiz_from_csv)

Write the whole quiz as CSV in csv, and send every picture it uses as an SVG drawing in images.

Use this header. Columns you don't need can be left out, except question, type and correct:
${FULL_HEADER}

Columns
${FULL_COLUMNS}

Pictures
- Wherever a picture makes a question clearer or is needed (a graph, tree, circuit, automaton, plot, geometry figure or diagram), draw it yourself as SVG. Put its path in the image column (images/name.svg), or inside question, option or group_stem text as ![short description](images/name.svg), and send the drawing in images with the same path.
- ${SVG_RULE}
- Tally refuses drawings with scripts, event attributes (onclick and the like), <foreignObject>, or links to anything outside the drawing: href and url() may only point to an #id inside it.
- Tally can't see the pictures in the student's files. Only use a web address for an image if the student gave it to you.
- The question text must not depend on colour alone, and must say what the picture shows ("the graph shown").

Exam presets
If the module has an exam (list_modules shows it) or you pass exam, every question must follow that exam's rules:
${EXAM_RULES}

For every question
- ${CSV_QUOTING_RULE}
- ${LATEX_RULE}
- When writing from the student's materials, they are the source of truth: don't add facts, numbers or definitions from outside them. Fill source with the material's label exactly as list_materials gives it, then the page or slide from the [Page N] or [Slide N] marks in its text, e.g. "Week 3 slides, p. 12", so Tally can link the question to that page. Don't use read_material's page number, which counts chunks of text, not pages.
- Make wrong options plausible, and vary the position of the right answer.

Example csv:
${FULL_EXAMPLE}

with images: [{ "path": "images/graph.svg", "svg": "<the drawing below>" }]
${FULL_EXAMPLE_SVG}`
