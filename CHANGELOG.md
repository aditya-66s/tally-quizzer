# Changes

Each version's section becomes its release notes, which Tally shows under **What's new** when it offers the update.

## 1.9.2

**Change FC1, CS1 and ELA.** In Settings → Exam presets, each of Tally's presets now has **Edit**: change its time limit, number of questions, marks, options or scoring. Modules and quizzes that use it follow the change, and it syncs. **Reset** puts it back as Tally ships it.

**Fixes:**
- CS1 questions are worth 1 mark each, not 4. Imports under CS1 give each question 1 mark, and Claude is told the same.

## 1.9.1

**Quizzes from Claude link to their pages.** When Claude makes a quiz, through Tally's connector or from the prompt you copy, it now writes each question's source as the material's name and page, such as “Week 3 slides, p. 12”. In results, **Open source** then takes you to that page. Quizzes you already have are unchanged.

## 1.9.0

**Your own exam presets.** In Settings → Exam presets, make a preset with its own scoring, time limit, number of questions, marks and options, or copy FC1, CS1 or ELA to start from one. Your presets sync and work for every module, including ones you make later.

**Studying:**
- **Weakest first** asks the questions you are least sure of first, as many as you choose.
- **Topic map**: each topic coloured by how well you know it.
- **Exam countdown**: set a module's exam date to see the days left, the questions still to secure and about how long that will take. Upcoming exams are on the dashboard.
- **Cram**: 10 to 60 minutes of rounds of eight, weakest first; what you miss comes back until you get it right.

**Read your materials in Tally.** Open a study material to read it: PDFs as they look, with zoom, and any file as text, page by page.
- **Open source**: in results, a question whose source names one of the module's materials, like “Week 3 slides, p. 12”, links to that page. Other questions look as before, and Settings → Materials turns the links off.
- **Highlights and notes**: select text to highlight it, add a note, or ask Claude to **Explain this**. Notes sync.
- **Quiz me on this page** makes a quiz from just that page.

**Claude and your mistakes:**
- **Explain with Claude** under a wrong answer: why it was wrong, the right idea, and how to spot it next time.
- **Study packs**: Claude turns your mistakes into a report and a set of slides, each saved as a PDF, with practice questions as a draft quiz.
- These use Claude Code when it is installed, or your AI key. Without either, copy the request into any Claude chat.

**Quick search.** Press Ctrl+K (⌘K on a Mac) to find modules, quizzes, questions, words in your materials and your notes.

**Fixes:**
- Module settings (preset, topics, and now the exam date) changed on one computer reach the other when they sync. Before, a module that was already on both computers kept its old settings.

## 1.8.1

**Fixes:**
- **On pace** could say you were behind when you weren't. With an exam preset, Tally divided your own time limit by the exam's number of questions rather than the quiz's: 30 minutes for a 10-question CS1 quiz gave a target of 1 min 12 s a question instead of 3 minutes. The target is now the exam's pace, or your own time limit spread over the quiz's questions when that is tighter. Results use the same target.
- Once every question is answered, **On pace** no longer counts time for one more question.

## 1.8.0

**Your study.** The dashboard and each module page have a new **Your study** section:
- **How much:** time today, this week, this month and in all, time per study day, your streak and longest streak, questions answered, and the quizzes, practice runs and sets you have finished.
- **Is it working?** Your score over the last 30 days against the 30 before, how often you get a question right first time, fix it after a mistake, and still get it right a week later; the points you gain by retaking a quiz; marks an hour and time per question; and whether changing your answer on choose-one questions tends to help.
- **How much you know:** how many questions are secure, learning, shaky or not tried yet, and how many questions and topics you have tried.
- **Modules compared,** on the dashboard: time this week and in all, questions answered, score, questions tried, secure and due for each module.

## 1.7.4

**Fixes:**
- Turning on **Mark written answers** in Settings → Claude said the request was not valid. It now turns on, so Claude can mark your written answers through Tally's connector.
- The green **Synced** note in the sidebar closes by itself after a few seconds, or straight away with its **×**. It comes back when Tally saves or brings in progress, or when sync needs you. Messages that pop up at the bottom of the window can also be closed with their **×**.

## 1.7.3

**Sync straight with Google Drive.** Tally can now sign in to Google and save to your Drive itself, over the internet, so a save reaches your other computer without waiting for the Google Drive app. To switch, open Settings → Sync on each computer and choose **Switch to Google Drive sign-in**. Tally makes its own **Tally sync** folder in your Drive and can only see the files it makes there.

**Fixes:**
- Tally could freeze for a while when it synced through a folder kept by Google Drive for desktop (or another sync app that keeps files online-only). Opening a file that was still downloading held up the whole app. Tally now reads and writes the sync folder in the background, and only reads a computer's saved state again when it has changed.

## 1.7.2

**Fixes:**
- After updating from 1.7.0, a computer with no data could still say **Up to date** and stay empty. This happened when it had saved its empty copy to the sync folder after the other computer's last save. An empty copy no longer hides one with your data, so the empty computer now takes your modules, quizzes and results the next time it syncs.

## 1.7.1

**Pause a quiz.** A **Pause** button next to the clock stops it and hides the questions until you press **Resume**.

**Fixes:**
- The quiz clock no longer stops when you switch to another window. It runs while the quiz is open, as it would in an exam, and stops only when you pause or leave the quiz.
- Sync could leave one computer empty while both said **Up to date**. This happened when both computers saved to the sync folder before the sync app (such as Google Drive for desktop) had passed the first one's save to the other. Each computer now keeps its own record in the folder, so neither can hide the other's save. A computer with no data takes the other's data when it next syncs, without asking.

## 1.7.0

**Claude can draw pictures for your quizzes.** Connected to Tally, Claude can now make quizzes with diagrams it draws (graphs, trees, circuits, labelled figures) and with every question type: short answer, matching, questions that share a passage or code, and exam presets. The draft shows the pictures when you review it.

**Change data folder.** In Settings, under Data, switch Tally to another data folder, such as a copy synced from your other computer, or start new data somewhere else. Your current data stays where it is.

**Intel Macs.** Tally is now built for Windows and Macs with Apple silicon. 1.6.2 is the last version for Intel Macs.

## 1.6.2

**Macs update inside Tally too.** Click **Update now**, then **Restart and update**: Tally downloads the new version, checks it, and replaces itself in Applications. No .dmg to download. This copy has to be installed by hand once; from then on it updates itself, as on Windows.

**Fixes:**
- Typing straight after a symbol button (¬, →, ∧ and the rest) under a short answer carries on after the symbol, instead of sometimes jumping back in front of what you typed.

**Linux builds have stopped.** Tally is released for Windows and macOS only. 1.6.1 is the last Linux AppImage.

## 1.6.1

**Fixes:**
- A question whose per-option marks are thirds written as decimals (3.33 or 3.3333 for each of three right options) imports instead of being refused for falling just short of its marks. Ticking all the right options scores full marks.
- The **Images and every type** prompt now asks for FC1 option marks that add up to exactly 10.

## 1.6.0

**Updates now come from this repository and install inside Tally.** On Windows and with the Linux AppImage, click **Update now**, then **Restart and update**: no installer to download. On a Mac, Tally offers the new `.dmg`. Copies older than 1.6.0 still check the original project, so install this one by hand.

**Exam presets.** Choose **FC1**, **CS1** or **ELA** when you import (or per module, or in a settings file beside the CSV) to set the quiz up like the real exam: scoring, time limit and a warning about blank answers. Tally checks the file against the exam's rules as it imports.

**Studying a module.** A module's **Study** panel draws on all its quizzes:
- **Generate a set** of N questions by topic, source or trap, weighted towards your weak topics.
- **Redo my mistakes** asks every question you last got wrong or partly wrong.
- **Review due** brings questions back after 1, 3, 7, 14, 30 and 60 days.

Results show each question's past answers, the traps you fell for, and your pace against the exam's target. Every answer can be exported as CSV or JSON.

**More kinds of question:**
- Any number of options.
- Short typed answers, with tolerances, units, number bases and logic.
- Matching questions.
- Questions that share a stem, such as a table or a trace.
- Per-option marks and feedback, and pinned options.
- Partial credit as in Moodle.
- Markdown, tables, code, natural-deduction proofs and images in questions.

Import a .zip of a CSV and its images. In **Help**, the new **Images and every type** prompt asks Claude, ChatGPT or Gemini for all of these, drawing diagrams as pictures, and for your exam's rules; it returns a .zip you import as it is. New optional CSV columns: `id`, `source` and `traps`. Every CSV from earlier versions imports and scores exactly as before.

**Fixes:**
- Practice sets made on two synced computers stay together after **Combine both**.
- Some page styles that weren't being applied now are.
