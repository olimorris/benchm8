# Benchm8: A Benchmark for Evaluating Language Models in n8n AI Agents and Workflows

*Oli Morris, n8n. Version 1 draft, December 2026.*

## Abstract

Benchm8 is a benchmarking tool built in n8n that answers the question teams ask when a new language model is released: *how will model X improve the business processes I already run?* Its centrepiece is a new way to test visual rule induction. Bongard problems, twelve panels split by an unwritten rule, are generated procedurally from LOGO drawing programs, so every problem is unseen, and their answers are kept out of the public repository. Each problem also has a text twin, the same scene given as a jittered drawing program, so the gap between a model's accuracy on the pictures and on the text, its perception gap, separates seeing from reasoning. The puzzles run inside real n8n workflows alongside data-analysis and tool-use tests, through the nodes customers use, and every business case is scored strictly and combined with token cost on one fixed 0-1000 scale, the Benchm8 score. Across eleven models, the puzzles separate models sharply: five low-cost models score 52-68% on the pictures, and only GPT-6.3 Astra labels every problem correctly in all three runs. Most models do about as well on pictures as on text: only Qwen4 35B's perception gap excludes zero, though DeepSeek V4.1 Flash scores 67.8% on text against 51.8% on pictures. Bongard accuracy does not significantly predict business accuracy. Claude Opus 5.5 has the highest Benchm8 score (930), ahead of GPT-6.2 Sol (924), GPT-6.3 Astra (914) and the best low-cost model, DeepSeek V4.1 Flash (910), but all four intervals overlap; the leading frontier models cost more per token and fail fewer cases.

<!-- compact -->

| Rank | Model | Tier | Score (95% CI) | Accuracy % | Cost/case USD | Bongard visual / text % |
|--|------------|-----|--------|----|-----|------|
| 1 | Claude Opus 5.5 | Frontier | 930 (908-946) | 90.3 | 0.0282 | 81.8 / 79.7 |
| 2 | GPT-6.2 Sol | Frontier | 924 (897-952) | 90.8 | 0.0074 | 83.1 / 88.6 |
| 3 | GPT-6.3 Astra | Frontier | 914 (881-947) | 91.5 | 0.0318 | 89.6 / 89.3 |
| 4 | DeepSeek V4.1 Flash | Low-cost | 910 (873-934) | 82.8 | 0.0057 | 51.8 / 67.8 |
| 5 | Qwen4 35B | Low-cost | 867 (814-903) | 81.3 | 0.0012 | 58.9 / 73.7 |
| 6 | Gemini 3.8 Flash | Low-cost | 858 (813-895) | 86.3 | 0.0211 | 85.0 / 87.5 |
| 7 | Gemini 4 Carbon | Frontier | 833 (729-906) | 86.8 | 0.0832 | 88.4 / 92.4 |
| 8 | Claude Haiku 5.5 | Low-cost | 813 (732-878) | 74.3 | 0.0012 | 53.9 / 56.3 |
| 9 | Gemini 4 Neon | Frontier | 789 (610-925) | 83.8 | 0.1131 | 87.2 / 90.7 |
| 10 | GPT-6 Luna | Low-cost | 738 (663-820) | 71.7 | 0.0008 | 67.9 / 64.0 |
| 11 | Gemini 3.5 Flash Lite | Low-cost | 163 (127-212) | 26.1 | 0.0007 | 54.8 / 50.9 |

: Benchm8 v1 leaderboard (Section 6). Score 0-1000, higher is better; failure weights 5 for data and tool use, 1 for Bongard; speed not scored. Gemini 4 Neon's cost is understated (Section 6).

## 1. Introduction

When a lab releases a model, the launch post reports scores on public benchmarks such as graduate-level science, competition mathematics and coding. These scores rank models on general capability, but they do not answer the question an n8n customer asks on release day: *how will model X improve the AI agents and workflows I already run in n8n?*

Three properties of AI steps in production workflows make general leaderboards a poor guide. First, a workflow step can run thousands of times without anyone watching, so its token bill and its failures both multiply with volume, and accuracy has to be weighed against cost instead of read alone. Most leaderboards report accuracy alone, or show cost and speed on a separate page, a practice Kapoor et al. criticise for agent benchmarks because it rewards needlessly costly systems [@kapoor2025agents]. Second, the harness matters. A model that performs well in a lab's own scaffold may fail when called through a platform's model, agent and tool nodes. Third, business tasks have a low tolerance for partial success: a refund issued to the right customer for the wrong amount still needs a person to fix it.

Benchm8 measures what a model does inside n8n. Each test is an n8n workflow modelled on work people hand to AI agents and workflows, every model is called through the same nodes, and the benchmark reports accuracy, cost and speed together with one headline number, the Benchm8 score, on a fixed 0-1000 scale. Its visual category tests few-shot rule induction with Bongard problems that are generated rather than collected, and pairs each with a text twin. This paper makes the following contributions:

- **Procedurally generated Bongard problems.** Problems are generated from LOGO drawing programs into a private pool, so a model cannot have seen them, and each suite version draws a fresh selection. Their answers are held out of the public repository. Classic Bongard problems were dropped after showing signs of memorisation (Section 3.1).
- **Text twins and a perception gap.** Each problem has a text twin, the same scene as a jittered drawing program that cannot be solved by comparing strings. The difference between visual and text accuracy gives a per-model perception gap with a confidence interval, separating seeing from reasoning (Sections 3.1 and 6).
- **A benchmark that runs in n8n.** The Bongard problems run as n8n workflows alongside data-analysis and multi-step tool-use tests, through the same model, AI Agent and tool nodes customers use (Section 3).
- **Strict, mostly deterministic evaluation.** Business cases score all-or-nothing (Bongard labels earn credit above chance), deterministic checks carry at least 70% of every case's credit, and a cross-vendor judge panel scores the remainder against a reference answer, with no judge scoring its own vendor (Sections 4.1-4.3).
- **A fixed-scale score per business outcome.** The Benchm8 score, from 0 to 1000, combines token cost per business case with failed cases counted at reader-adjustable failure weights. Its anchors are fixed, so a published score does not move as models are added (Section 4.5). Three-run reliability and confidence intervals accompany it (Section 4.6).
- **Versioned, fingerprinted tests.** Test workflows are frozen into a git repository with content hashes, and every run records the hash of the test it ran (Section 3.5).

## 2. Related Work

### 2.1 Business-task and agent benchmarks

The closest work is Zapier's AutomationBench, which asks agents to complete multi-app business workflows in a simulated company with 47 SaaS tools across sales, marketing, operations, support, finance and HR [@shepard2026automationbench; @zapierAutomationBenchRepo]. Scoring is deterministic on the final state of the simulated apps, with no LLM judge, and a task counts only if every assertion passes. Version 1.5 runs each task five times and counts only tasks solved on all five [@zapier2026automationbench15]. Artificial Analysis runs an independent version, AutomationBench-AA, on Zapier's private held-out set, with partial credit for objectives met and zero for any guardrail violation [@aaAutomationBenchAA]. $\tau$-bench evaluates agents that serve a simulated user under domain policies, compares the final database state with a goal state, and introduces pass$^k$, the probability that all $k$ trials succeed, as a reliability measure [@yao2024taubench]. The Berkeley Function Calling Leaderboard (BFCL) matches function calls against an answer key, largely by abstract syntax tree comparison [@patil2025bfcl]; an Epoch AI review found defects in 24 of 50 sampled tasks [@epoch2026bfclreview].

$\tau^2$-bench extends $\tau$-bench to a telecom domain in which the user also acts on shared state [@barres2026tau2bench]. AppWorld simulates nine everyday apps with 457 APIs and scores 750 tasks with state-based unit tests that accept any valid solution path and also check for unintended changes [@trivedi2024appworld]. WorkArena evaluates web agents on 33 knowledge-work tasks in a hosted ServiceNow instance [@drouin2024workarena], and TheAgentCompany builds a simulated software company in which the best agent completed 30% of professional tasks autonomously [@xu2025theagentcompany]. AgentBench spans eight interactive environments and attributes most failures to poor long-term reasoning, decision-making and instruction following [@liu2024agentbench]. ToolBench, by contrast, calls over 16,000 live APIs and scores trajectories with an LLM judge [@qin2024toolllm]. GAIA withholds answers to 300 of its 466 questions for a leaderboard and designs each question to have a short, exactly checkable answer [@mialon2024gaia].

For data work, DA-Code gives agents a code sandbox over real datasets, where the best models reached 30.5% accuracy [@huang2024dacode]; InfiAgent-DABench converts open-ended analysis questions into closed-form answers so they can be checked without a judge [@hu2024infiagentdabench]; and TableBench finds a substantial gap between academic table benchmarks and industrial tabular reasoning [@wu2025tablebench].

These benchmarks share Benchm8's preference for deterministic, state-based checks. None runs in n8n's nodes, and none folds cost into its score. AutomationBench asks whether an agent can finish a whole cross-app workflow without error; Benchm8 asks how much a model improves the AI steps inside workflows people already run, and at what token cost.

### 2.2 Leaderboards and evaluation frameworks

The Artificial Analysis Intelligence Index averages pass@1 scores across nine evaluations of knowledge work, coding, science and general knowledge, with AutomationBench-AA at 5% weight [@aaIntelligenceMethodology]. It reports cost to run the index, output speed, time to first token and end-to-end time alongside, but not combined with, accuracy [@aaPerformanceMethodology]. LMArena (formerly Chatbot Arena) fits a Bradley-Terry model to blind pairwise human preferences [@chiang2024chatbotarena]; its scores are relative and move as models are added. HELM measures many scenarios on several metrics, including accuracy, calibration, robustness and efficiency, without a single trade-off score [@liang2023helm]. Kapoor et al. argue that agent evaluations should optimise cost and accuracy jointly and report the cost-accuracy Pareto frontier [@kapoor2025agents]. HELM's efficiency work shows that runtimes measured through black-box APIs conflate the model with the provider's serving stack and load [@narayanan2023efficiency]. Frameworks such as EleutherAI's lm-evaluation-harness [@biderman2024lessons; @eleutherHarnessRepo], the UK AI Security Institute's Inspect [@aisiInspect] and promptfoo [@promptfooAssertions] provide machinery for writing evaluations, including model-graded rubrics, but are tools rather than benchmarks of business work.

Table 2 summarises how these benchmarks relate to the question Benchm8 addresses.

| Benchmark | Scoring | Gap for an n8n customer |
|-------------|-----------|-----------|
| AutomationBench [@shepard2026automationbench] | Final-state checks; all assertions must pass | Zapier harness; no cost in score |
| AutomationBench-AA [@aaAutomationBenchAA] | Partial credit; zero on guardrail violation | Same harness gap; efficiency reported separately |
| AA Intelligence Index [@aaIntelligenceMethodology] | Weighted pass@1 | Mostly not business tasks; trade-off left to reader |
| BFCL v4 [@patil2025bfcl] | Call matching against answer key | Tests the call, not the business outcome |
| $\tau$-bench [@yao2024taubench] | Final database state; pass$^k$ | Customer-service dialogue; no cost or speed |
| LMArena [@chiang2024chatbotarena] | Bradley-Terry on human votes | Preference, not correctness; relative scores |
| HELM [@liang2023helm] | Per-metric, per-scenario | Academic scenarios; no single trade-off |

: Benchmarks related to Benchm8 and the question each leaves open for an n8n customer. Evaluation frameworks (lm-evaluation-harness, Inspect, promptfoo) are omitted because they do not publish model comparisons.

## 3. The Benchm8 Tasks

Version 1 has three categories and 20 tests: ten Bongard problems, five data tests and five tool-use tests. Each Bongard problem also has a text twin (Section 3.1), so a model runs 30 tests in all. The categories correspond to three jobs an AI step often does in an n8n workflow: infer a rule from examples and apply it, analyse a batch of data, and act through tools. This section describes each category, then how tests are built, calibrated and versioned. Appendix A lists the data and tool-use tests.

### 3.1 Bongard problems

**What a Bongard problem is.** Bongard problems come from Mikhail Bongard's 1967 book on pattern recognition, translated into English in 1970 [@bongard1970; @wikipediaBongard]. Each problem shows twelve small pictures, or *panels*, split into two groups of six. Every panel on the left follows a rule that every panel on the right breaks, and the solver has to work out the rule from those examples alone (Figure 1). Hofstadter described the skill of solving them as close to "the core of 'pure' intelligence" [@hofstadter1979; quoted in @wikipediaBongard]. The task, inferring an unwritten rule from a few positive and negative examples and then applying it, is also a common business job: deciding which invoices to escalate or which leads to pass to sales, from examples rather than a written policy.

![An example Bongard problem from the Benchm8 pool (not part of the v1 test set). Every panel on the left shows two complete circles, moved and resized. Every panel on the right shows one circle and one figure that starts like a circle but has one curved stroke changed, so it no longer closes. Position and size never matter. In a Benchm8 test the model sees a sheet like this, labels four new panels as left or right, and states the rule in words.](figures/bongard-example.png){width=75%}

**Why they are hard for language models.** Multimodal language models, which accept images as well as text, still do poorly on Bongard problems. Małkiński, Pawlonka and Mańdziuk tested eight multimodal models on three Bongard datasets: the models had some success on real-world photographs but struggled with the classic synthetic drawings, and re-drawing those concepts as realistic images (Bongard-RWR) did not close the gap, which points to limits in abstract visual reasoning rather than drawing style [@malkinski2025reasoning]. Bongard-RWR+ scaled this to 5,400 human-checked problems and found that vision-language models recognise coarse concepts but consistently miss fine-grained ones [@pawlonka2026rwrplus]. On Bongard's original 100 problems, the best model in Bongard in Wonderland, o1, solved 43, and models missed concepts people find trivial, such as spirals [@wust2024wonderland]. The same weakness appears outside Bongard problems: on Raven's Progressive Matrices, vision-language models lag far behind their text reasoning, mainly because they fail to perceive and separate the patterns in the panels [@zhang2024visualdeductive]. Solvers built for the task take a different route: Depeweg, Rothkopf and Jäkel describe each concept as a short program in a visual language and infer it by Bayesian inference, with the pragmatic assumption that the examples were chosen to teach the concept [@depeweg2024solving]. Other Bongard benchmarks use natural images of human-object interactions (Bongard-HOI) [@jiang2022bongardhoi] or free-form real-world concepts (Bongard-OpenWorld, best approach about 64% against 50% for guessing) [@wu2024bongardopenworld].

**Why Benchm8 uses them.** Few-shot visual abstraction is a documented weakness of current models, so the category separates models. Many business processes start with images: receipts, scanned forms, product photos, screenshots in support tickets. All the models in v1 accept images, so the category excludes none of them. ARC-AGI-2, the best-known current benchmark of few-shot rule induction, keeps private evaluation sets for the same contamination reasons [@chollet2025arcagi2]; Benchm8 uses Bongard problems instead because ARC tasks are grids that can be written as text, whereas business inputs such as receipts arrive as images, and because a generator gives an unlimited supply of fresh problems with known answers. The cost is that a visual test mixes perception with reasoning, which the text twins below address. Images also cost more tokens than text, which counts against a model in the cost figure, as it would for a customer.

**The Benchm8 test.** Each test shows the twelve-panel sheet and four new query panels. The model labels each query *left* or *right* and states the rule in words. The labels are checked automatically; the stated rule is scored by the judge panel (Section 4.2), because correct labels with a wrong rule usually mean luck or a shortcut.

**How the problems are generated.** All problems are generated with NVIDIA's Bongard-LOGO generator, released under the MIT licence [@nie2020bongardlogo; @nvlabsBongardLogoRepo], which draws each panel from a short program in the LOGO drawing language, so the rule is known exactly. Problems come from fresh random seeds; none is taken from the public Bongard-LOGO dataset, which may be in training data. Bongard-LOGO has three problem types: free-form shapes, basic shapes and abstract properties such as convexity or symmetry. Two changes were made to the generator. Stroke textures no longer differ between the two sides, removing a known shortcut in which texture gives away the side. Candidate problems with borderline panels, where a careful person could reasonably disagree with the label, are discarded. A pool of 100 problems was generated once and stored privately. Each suite version uses a fixed selection of ten, stratified across the three types, and later versions rotate in unused problems, so a model cannot benefit from having seen an earlier version. Bongard's original problems were tried during development and dropped: all six low-cost v1 models solved the ones tried, and Claude Sonnet 5.5 identified one by its number in Bongard's collection. This contrasts with low published scores on the same problems [@wust2024wonderland] and suggests memorisation, since the classic problems and their solutions are widely published.

**Text twins.** Each Bongard problem also has a text twin: the same twelve panels and four queries, given as the LOGO drawing programs that produced them instead of as images. The twin keeps the rule and the answers, so the difference between a model's visual and text accuracy, the *perception gap*, estimates how much of its visual failure comes from seeing rather than reasoning. Programs could give the answer away, so three measures prevent it. Shape names and other identifiers are stripped, leaving only drawing steps and their numbers. Panel order is randomised, so position carries no signal. Each closed stroke starts at a random joint and runs in a random direction, so programs for the same figure do not match line by line. And every panel is jittered from the problem's seed: the drawing is rotated (0-360 degrees) and scaled (0.75-1.3), joints move by up to 3% of the stroke's size and arc sweeps by up to 4 degrees, so equal shapes never share exact numbers. A jittered panel must keep its side, or the jitter is resampled, and the generator rejects any twin in which a left and a right program are at most one token edit apart. The images and answers are unchanged. The twin is scored exactly like the visual problem, and counts as a business case of its own. Bongard accuracy is the mean of the visual and text accuracies, and the perception gap is reported per model in Section 6 (Table 6).

### 3.2 Data analysis

The model receives roughly 80 to 200 synthetic records shaped like data in real n8n templates (orders, support tickets, leads, ad campaigns, inventory events) and must compute figures, flag rows that match a condition and summarise its findings. This is work people hand to a model instead of writing a Code node, typically as a single LLM call with no code tool. It therefore tests in-context computation: whether a model can compute over a batch without dropping or inventing rows. Data benchmarks that give the model a code interpreter [@huang2024dacode; @hu2024infiagentdabench] measure a different skill. Batches are large enough to rule out inspection by eye and small enough to fit any current model's context window. Three of the five tests are multi-step challenges in which an early slip carries through: reconciling a payout report against orders, refunds and fees; computing support response times in business hours across three time zones with holidays; and replaying an inventory ledger to find the true stock position.

### 3.3 Tool use

The model receives a business task and a set of simulated tools (reading email, looking up contacts, creating tasks, scheduling meetings) and must call the right tools, in a workable order, with the right arguments. Tool-calling agents fail in ways single-call tests miss: the wrong tool, the right tool with a wrong argument, or a task abandoned halfway. The tools return fixed, pre-written data, so every run starts from the same state and the outcome can be checked exactly; live APIs would make scores depend on external systems and the network. Checks include negative conditions, such as no refund for an ineligible request and no cancelled appointment, so a model that takes an unrequested action fails. In the hardest test, one calendar hold fails partway through, and the model must notice the failure and re-plan rather than report success.

### 3.4 How tests are built

**Synthetic data.** All records, emails and contacts in the data and tool-use categories are invented for the test. Real customer data cannot be used for privacy reasons, public datasets are likely in training data, and anonymised real data carries re-identification risk and still leaks the structure of real businesses. The cost is realism, discussed in Section 7.

**Hidden answers.** Each test is a workflow that stores its expected answers in nodes the model never sees. The model receives only the task; the workflow grades the answer and records every check outcome and, where needed, the answer passed to the judges.

**Business cases.** Each test is divided into business cases, the units of work a person would check or fix one at a time. In tool use a case is one lead, one refund or one ticket; in the data category a case is one deliverable, such as a reconciliation's list of unmatched payments; a Bongard problem is one case. Section 4.1 explains how cases are scored.

### 3.5 Calibration and versioning

**Calibration.** A test earns its place only if it separates models. Benchmarks lose that power as scores approach the ceiling and as their questions leak into training data; MMLU [@hendrycks2021mmlu] and GSM8K [@cobbe2021gsm8k] are widely cited examples, and LiveBench responds by refreshing questions and scoring only against objective answers [@white2025livebench]. In the Benchm8 pilot, most low-cost models scored close to 100% on the first tool-use tests. Each test must now meet two conditions before a suite version is frozen: a strong reference model, Claude Sonnet 5.5, scores at least 90%, showing the task is solvable from what the model is given and the checks do not penalise valid answers; and low-cost models spread out rather than clustering at either end. Tests that failed the second condition were replaced with the challenge tests described above. Calibrating against today's models ties the suite's difficulty to them, so tests will saturate again and need replacing.

**Versioning.** Because test workflows are easy to change in n8n, each suite version is frozen. A freeze command copies every test workflow into a git repository and records a fingerprint for each: a SHA-256 hash, a short code that changes whenever the workflow's nodes or connections change. The set of frozen tests is a suite version. Every run records the fingerprint of the test it ran, and the runner refuses to run a test that has changed since it was frozen. Scores are compared only within a suite version, because a small change to one test's wording or checks can move scores by a few points; when the suite changes, models are rerun.

## 4. Evaluation

Benchm8 evaluates every answer at the level of the *business case*. Accuracy, cost and the Benchm8 score are all expressed per case. Throughout this section, $r = 1, 2, 3$ indexes the three runs of a test, $t$ a test, $i$ a business case within a test and $g$ one of the three categories.

### 4.1 Business cases and checks

Wherever an answer has a right value (a total, a set of flagged rows, a tool called with the right email address) a deterministic check scores it, meaning plain code compares the answer with the expected value. Deterministic checks are free, instant, reproducible and auditable. A wrong or unreadable answer fails that check; a provider error fails every check and is recorded as an error.

Test $t$ contains $n_t$ business cases, and all cases in a test carry equal weight. Case $i$ has its own set of checks, $X_i$. Its credit in run $r$, written $u_{i,r}$, is 1 if every one of those checks passes and 0 otherwise:

$$
u_{i,r} = \begin{cases} 1 & \text{if every check in } X_i \text{ passes in run } r, \\ 0 & \text{otherwise.} \end{cases} \tag{1}
$$

In other words, a case is either done or not done; there is no credit for getting most of a refund right.

**Why strict cases.** Partial credit per check was used in the pilot and abandoned for two reasons. A business process done almost right is still wrong and needs a person to fix it, so scoring it at 80% overstates the model. Per-check credit also compressed scores: mid-range models landed between 90% and 100% on tool use because most checks were easy and the one discriminating check carried few points. AutomationBench applies the strict rule to a whole task [@shepard2026automationbench]. With five tests in the data and tool-use categories, whole-task pass or fail would put category scores in steps of 20 points and let one flaky check swing a result, so Benchm8 applies it per case. A model that handles six of the eight refunds in the refund test still outscores one that handles none, and per-check results are stored so other groupings can be recomputed from the same data.

**Bongard labels above chance.** Each Bongard query label is a choice between left and right, so a model guessing at random expects half of the four labels right. A Bongard problem therefore earns label credit only for doing better than chance. If $\ell_r$ is the number of correct labels out of four in run $r$, the label credit is

$$
u^{\text{bongard}}_{r} = \max\!\left(0,\; \frac{\ell_r / 4 - 1/2}{1/2}\right). \tag{2}
$$

In other words, two correct labels (what guessing gives) earn nothing, three earn half credit and four earn full credit. Giving label credit only when the judged rule is correct was rejected, because it would make the automatic part of the score depend on the judges.

### 4.2 The judge panel

Some answers have no single right form, such as a stated Bongard rule or a written summary of a data set. These are scored by a panel of three judge models, one each from Anthropic, OpenAI and Google. Each judge receives a rubric (a short list of criteria, such as "factual accuracy" or "key insight"), a reference answer written with the test, and the answer under test, and gives each criterion a mark from 0 to 3 (missing, partial, mostly there, complete).

**Judge biases.** LLM judges are useful but biased. They favour answers in certain positions, longer answers and answers from their own model family, while strong judges still agree with human preferences more than 80% of the time [@zheng2023judging]. Ye et al. catalogue twelve judge biases and find significant ones even in strong judges [@ye2025justice]. Length bias is large enough to change rankings: correcting for it raised AlpacaEval's correlation with Chatbot Arena from 0.94 to 0.98 [@dubois2024lengthcontrolled]. Models can recognise their own outputs and rate them higher [@panickssery2024self], although judges also favour text that is simply familiar to them, whoever wrote it [@wataoka2024selfpreference]. Even with a reference answer, only the largest judges align reasonably with humans, and they remain lenient [@thakur2025judging]. A panel of judges from different model families agrees with human judgements more closely than a single strong judge [@verga2024juries].

**How Benchm8 responds.** A panel from three vendors dilutes any single vendor's house style [@verga2024juries]. No judge scores a model from its own vendor, which removes self-preference, the bias most likely to distort a comparison of vendors; Anthropic, OpenAI and Google models are therefore scored by two judges and other models by three. A reference answer anchors each judge to what the test author meant [@thakur2025judging]. The four-level scale is a design judgement: each level has a plain meaning, which should make marks more consistent than a ten- or hundred-point scale, although this has not been tested for Benchm8's rubrics.

**The judge score.** Write $\mathcal{J}_r$ for the set of judges allowed to score run $r$ (the panel minus any judge from the subject model's vendor) and $|\mathcal{J}_r|$ for how many there are (two or three). Judge $k$ awards $s_k$ marks in total across the rubric, out of a maximum of $s_k^{\max}$ marks (3 per criterion). The judge score for the run is the average, across the eligible judges, of the share of available marks each judge awarded:

$$
\bar{q}_r = \frac{1}{|\mathcal{J}_r|} \sum_{k \in \mathcal{J}_r} \frac{s_k}{s_k^{\max}}. \tag{3}
$$

In other words, $\bar{q}_r$ is a number between 0 and 1: 1 means every eligible judge gave full marks on every criterion. A judge that returns no usable score is left out of the mean. The judge score belongs to the run, so every case in that run receives the same judged share (Eq. 4).

### 4.3 Accuracy

Each test fixes how much of its credit comes from the judges. If test $t$ has $P_t$ points for deterministic checks and $J_t$ points for judged answers, the judge weight is $w_t = J_t / (P_t + J_t)$, and Benchm8 caps it at 0.3. The accuracy of case $i$ in run $r$ blends the case's automatic credit with the judge score:

$$
A_{i,r} = (1 - w_t)\,u_{i,r} + w_t\,\bar{q}_r, \qquad w_t = \frac{J_t}{P_t + J_t} \le 0.3. \tag{4}
$$

Here $u_{i,r}$ is the strict credit from Eq. (1), or the label credit from Eq. (2) for a Bongard problem. In other words, at least 70% of every case's accuracy comes from checks that give the same result every time, and at most 30% from the judges. A cap of 50% would allow richer open-ended tasks and was rejected because it would make half the score depend on the least repeatable part of the process. In a Bongard problem the judged rule carries $w_t = 1.5/5.5 \approx 27\%$.

Category accuracy $A_g$ is the average of $A_{i,r}$ over every case in every run of every test in category $g$, and overall accuracy $A$ is the average of the three category accuracies:

$$
A_g = \frac{\sum_{t \in g} \sum_{r=1}^{3} \sum_{i=1}^{n_t} A_{i,r}}{\sum_{t \in g} 3\,n_t}, \qquad A = \frac{A_{\text{bongard}} + A_{\text{data}} + A_{\text{tooluse}}}{3}. \tag{5}
$$

In other words, every case counts equally within a category, and every category counts for a third of the total, however many cases it holds. Tool use has 29 cases, data 24 and Bongard 20 (ten problems, each shown as a picture and as text), so weighting by case count alone would let tool use dominate; equal category weights make each category's influence a stated choice, independent of how many cases it holds. The Benchm8 score (Section 4.5) weighs categories differently, by failure weight.

### 4.4 Cost and speed

**Cost.** A run's token cost is $c_r = T^{\text{in}}_r\,\pi^{\text{in}} + T^{\text{out}}_r\,\pi^{\text{out}}$, where $T^{\text{in}}_r$ and $T^{\text{out}}_r$ are the input and output tokens summed over every call to the model under test in that run, and $\pi^{\text{in}}$ and $\pi^{\text{out}}$ are the model's prices per token. Reasoning tokens count as output because providers bill them that way. A run of test $t$ produces $n_t$ business outcomes, so its cost per case is $c_r / n_t$, and the token cost per case for category $g$ is

$$
\bar{c}_g = \frac{\sum_{t \in g} \sum_{r=1}^{3} c_r}{\sum_{t \in g} 3\,n_t}. \tag{6}
$$

In other words, $\bar{c}_g$ is the total token bill for the category divided by the number of business cases it produced. The mean is used because cost adds up: an expensive outlier run is a real cost to a team running a workflow a thousand times. Prices are stored separately from token counts, so a model can be re-priced at a negotiated rate without being rerun.

**Speed.** A run's model time, $\tau_r$, is the total time spent waiting for the model across every call in that run, measured on the model node; time spent in tools is excluded. The speed figure for category $g$ is the median model time per case:

$$
\tilde{\tau}_g = \operatorname{median}\left(\frac{\tau_r}{n_t}\right), \tag{7}
$$

taken over the runs in the category, with each run counted once per case it holds. In other words, $\tilde{\tau}_g$ is the typical number of seconds the model takes per business case. The median damps a single slow response from a congested provider, as in Artificial Analysis's methodology [@aaPerformanceMethodology]. Only model time is measured, because simulated tools return instantly and real ones vary by service. End-to-end time is used instead of time to first token, because a workflow waits for the whole answer before its next node runs. Measured time includes the serving provider's hardware and load as well as the model [@narayanan2023efficiency]; Section 7 discusses this.

### 4.5 Headline: the Benchm8 score

The headline is the Benchm8 score, on a fixed scale from 0 to 1000 where higher is better. A model starts from 1000 and loses points for every business case it gets wrong, more for failures that matter more, and a few points for what it spends on tokens. A model that got every case right without spending anything would score 1000; a model that got every case wrong would score 0. It is not a percentage, and other models cannot move it.

**Weighted failure cost.** The score is built from the expected cost of one business case: what the model spends on tokens, plus the chance it fails times how much a failure matters. For each category,

$$
K_g = \bar{c}_g + \lambda\,\tilde{\tau}_g + (1 - A_g)\,h_g, \qquad K = \frac{K_{\text{bongard}} + K_{\text{data}} + K_{\text{tooluse}}}{3}. \tag{8}
$$

Here $h_g$ is the *failure weight* of category $g$: a number that says how much one failed case counts, on the same scale as token cost in USD, so a weight of 5 counts a failed case as heavily as 5 USD of tokens. $1 - A_g$ is the expected share of cases that fail, and $\lambda$ is a weight on one second of model time, which is 0 in v1 (speed is not scored; see below). In other words, $K_g$ is what a case costs in tokens plus its expected failures, each counted at its weight.

**The score.** A model that fails every case and spends nothing on tokens has $K_{\text{fail}} = (h_{\text{bongard}} + h_{\text{data}} + h_{\text{tooluse}})/3$, which is $(1 + 5 + 5)/3 \approx 3.67$ with the v1 weights. The score measures how far a model is from that floor:

$$
S = 1000 \left(1 - \frac{K}{K_{\text{fail}}}\right). \tag{9}
$$

In other words, the further a model's weighted failure cost is below that of total failure, the higher it scores. With $\lambda = 0$, Eq. (9) can be rewritten as $S = 1000\,(A_h - \bar{c}/\bar{h})$, where $A_h = \sum_g h_g A_g / \sum_g h_g$ is accuracy weighted by failure weight, $\bar{c}$ the mean category token cost per case and $\bar{h}$ the mean failure weight. So the score is a failure-weighted accuracy out of 1000, less a token-cost deduction: a model that spends 0.0367 USD per case on tokens loses 10 points. Because the failure weights differ, data and tool use each carry 5/11 of the score and Bongard 1/11, unlike the plain accuracy $A$, where each category carries a third. A model scores below 0 only if its token cost per case exceeds $\bar{h}A_h$, which is at most 3.67 USD; the most expensive v1 model spends 0.113 USD.

**Why one score.** Combining accuracy and cost in one number means deciding how much a point of accuracy is worth against a cent of cost. Most scores hide that decision; Eq. (8) makes it explicit and checkable as the failure weight $h$.

**Why the business case is the unit.** Cost and failure must be counted in the same unit for their sum to mean anything. A test is not a natural unit: the refund test holds eight requests and a Bongard test one problem, so a failure per test would count one wrong refund the same as eight. Dividing run cost by the cases it produced and counting $h$ per failed case puts both terms on a per-outcome basis.

**Independence.** $S$ depends only on the model's own measurements and published constants, and both ends of the scale are fixed by the failure weights, not by other models. Adding a model never moves another model's score, and expensive frontier models are not squashed against a ceiling set by the field. Changing $h$ or $\lambda$ changes every model's score, but all inputs are stored, so any table can be recomputed for any setting.

**Default failure weights.** Data and tool-use cases have $h = 5$ and Bongard problems $h = 1$. These are made-up numbers, not measured costs. They express two judgements: that a failed data or tool-use case (a wrong refund, a bad lead, a missed SLA flag) matters five times as much as a missed Bongard problem, and that any failure matters far more than the fraction of a cent most models spend on tokens per case. They are provisional: further research is planned to ground them in support and operations data from n8n customers, and to consider per-test weights and a heavier weight for failures likely to go unnoticed.

**Speed is not scored.** Model time is measured and published next to the score, but $\lambda = 0$, so it does not affect the score, and 1000 does not mean instant. Measured time mixes the model with the provider's routing and load, and v1 calls some models through OpenRouter and others directly (Section 7). Scoring speed is a candidate for v2.

**Crossover failure weight.** For two models in one category with $\lambda = 0$, where model 1 is more accurate ($A_1 > A_2$) and more expensive ($\bar{c}_1 > \bar{c}_2$), the failure weight at which their scores are equal is

$$
h^{*} = \frac{\bar{c}_1 - \bar{c}_2}{A_1 - A_2}. \tag{10}
$$

In other words, if failures matter more than $h^{*}$, the more accurate model scores higher; if less, the cheaper model does. A model that is both cheaper and more accurate than another scores higher at every $h$.

**Worked example.** Table 3 applies Eqs. (8) and (9) to four hypothetical models in a single category at three failure weights. With one category the score reduces to $S = 1000\,(A - \bar{c}/h)$. At the default $h = 5$, C scores highest: it is four points less accurate than D but 13 times cheaper per case. As $h$ rises, accuracy matters more, and at $h = 10$ the most accurate model, D, scores highest; the crossover between C and D is $h^{*} = (0.40 - 0.03)/(0.95 - 0.91) = 9.25$. As $h$ falls, as in low-stakes tagging, the cheaper of two close models wins. The ranking is meant to follow how much being wrong matters.

| Model | $A$ | Cost/case (USD) | $S$, $h = 2$ | $S$, $h = 5$ | $S$, $h = 10$ |
|---|---|----|----|----|----|
| A | 0.70 | 0.0003 | 700 | 700 | 700 |
| B | 0.82 | 0.002 | 819 | 820 | 820 |
| C | 0.91 | 0.03 | 895 | 904 | 907 |
| D | 0.95 | 0.40 | 750 | 870 | 910 |

: Worked example: Benchm8 score (0-1000, higher is better) for four hypothetical models in one category at three failure weights $h$, with $\lambda = 0$.

### 4.6 Reliability and uncertainty

**Reliability.** The mean accuracy is the right input to an expected cost, but a customer running a step unattended also needs to know how often it fails on the same input. Benchm8 reports pass$^3$, the share of business cases that pass in all three runs, following the pass$^k$ measure of $\tau$-bench [@yao2024taubench]. If $I_g$ is the set of cases in category $g$ and $|I_g|$ their number,

$$
\text{pass}^3_g = \frac{1}{|I_g|} \sum_{i \in I_g} u_{i,1}\,u_{i,2}\,u_{i,3}, \qquad \text{pass}^3 = \frac{\text{pass}^3_{\text{bongard}} + \text{pass}^3_{\text{data}} + \text{pass}^3_{\text{tooluse}}}{3}, \tag{11}
$$

where for a Bongard problem $u_{i,r} = 1$ only when all four labels are right. In other words, a case counts towards pass$^3$ only if the model got it right three times out of three. Judged answers are left out, and cases are matched across runs by their position in the test.

**Uncertainty.** Every published $A$ and score $S$ carries a 95% confidence interval from a bootstrap: the scores are recomputed 10,000 times, each time drawing the tests of each category at random with replacement and keeping each test's three runs together, and the interval spans the middle 95% of the results. This reflects how much the score depends on which tests happen to be in the suite, and is preferred to a simple error bar over all runs, which would understate uncertainty on a benchmark this small [@bowyer2025clt]. With five tests in the data and tool-use categories, these intervals are approximate and likely too narrow; gaps between models that fall inside them should not be read as a ranking.

## 5. Experimental Setup

**Models.** Version 1 evaluates eleven models (Table 4): six low-cost models, chosen to keep the cost of a full run low while the method settled, and five frontier models from Anthropic (Claude Opus 5.5), OpenAI (GPT-6.2 Sol, GPT-6.3 Astra) and Google (Gemini 4 Carbon, Gemini 4 Neon). Prices are list prices retrieved on 17 December 2026, from OpenRouter for models routed through it and from the vendor's pricing page for Claude Opus 5.5 and GPT-6.2 Sol, and are stored as editable configuration.

| Model | Route | Input (USD/M tokens) | Output (USD/M tokens) | Temperature |
|--------------|----------|-------|-------|-----|
| anthropic/claude-haiku-5.5 | OpenRouter | 0.10 | 0.50 | default |
| openai/gpt-6-luna | OpenRouter | 0.10 | 0.50 | default |
| google/gemini-3.8-flash | OpenRouter | 0.825 | 4.125 | 0 |
| google/gemini-3.5-flash-lite | OpenRouter | 0.30 | 2.50 | 0 |
| deepseek/deepseek-v4.1-flash | OpenRouter | 0.05 | 0.48 | 0 |
| qwen/qwen4-35b-a3b | OpenRouter | 0.02 | 0.15 | 0 |
| anthropic/claude-opus-5.5 | Anthropic API | 4.00 | 20.00 | default |
| openai/gpt-6.2-sol | OpenAI Responses API | 2.00 | 10.00 | default |
| google/gemini-4-carbon | OpenRouter | 4.00 | 20.00 | 0 |
| openai/gpt-6.3-astra | OpenRouter | 8.00 | 40.00 | default |
| google/gemini-4-neon | OpenRouter | 3.00 | 15.00 | 0 |

: Models evaluated in v1, with the route each is called through, list prices on 17 December 2026 and the sampling temperature used.

**Judges.** The judge panel consists of anthropic/claude-opus-5.5, openai/gpt-6.2-sol and google/gemini-4-carbon, three of the frontier models under test. Under the vendor rule (Section 4.2), each Anthropic, OpenAI and Google model is scored by the two judges from the other vendors (GPT-6.3 Astra, for example, by Claude Opus 5.5 and Gemini 4 Carbon), and the DeepSeek and Qwen models by all three.

**Harness.** Tests run as workflows on an n8n Cloud instance. The subject model is chosen by n8n's Model Selector node, which routes each run to one of four chat model nodes: the shared OpenRouter node, used by the six low-cost models, Gemini 4 Carbon, Gemini 4 Neon and GPT-6.3 Astra, or the native Anthropic or OpenAI node, used by Claude Opus 5.5 and GPT-6.2 Sol so they run on the vendor's own API. GPT-6.2 Sol is called through OpenAI's Responses API. Gemini 4 Carbon runs through OpenRouter on every test: n8n's native Gemini node could not pass the Bongard images, and it leaves thinking tokens out of the reported usage, which would understate cost. Its OpenRouter price equals Google's list price. GPT-6.3 Astra runs at OpenRouter's default settings, which appear to give it little or no reasoning: on one Bongard problem it produced about 45 completion tokens, against about 1,000 for GPT-6 Luna. Every model runs at its provider's defaults, so Astra's score and cost reflect that setting. Every route sends the same prompts through the same nodes, so differences come from the model and its provider rather than from the harness. Each model call has a 5-minute timeout and up to two retries. Data tests call the model through n8n's Basic LLM Chain node. Bongard and tool-use tests use the AI Agent node; Bongard panels are passed as images from a Google Drive folder, and tool-use tools are n8n sub-workflows that return canned data. n8n's first-class Agents were considered and not used in v1: they currently treat the OpenRouter, DeepSeek and Alibaba providers as accepting no attachments, so images never reach the model, and they add roughly 20,000 tokens of system prompt per call, which would dominate the cost of a short task.

**Sampling and runs.** Each model runs each test three times, for 990 subject runs across the eleven models (11 models $\times$ 30 tests $\times$ 3 runs, counting the ten text twins as tests) plus judge calls. All 990 were scored; three of them, Gemini 4 Neon's Payout reconciliation runs, hit the model timeout and scored 0 (Section 6). An earlier 90 runs of Gemini 4 Carbon through n8n's native Gemini node were superseded and are excluded from scoring; the raw records are kept. Each model is scored on 73 business cases in each pass through the suite: 20 Bongard cases (10 visual problems and their 10 text twins), 24 data cases and 29 tool-use cases. Failure weights are $h = 1$ for Bongard and 5 for data and tool use, with $\lambda = 0$ and a bootstrap of 10,000 resamples (seed 20261217). Hosted models vary between runs even at temperature 0: Atil et al. observed accuracy swings of up to 15% across repeated runs [@atil2025nondeterminism], and agentic trajectories diverge within the first few percent of tokens [@bjarnason2026randomness]. Temperature 0 is still requested where the model accepts it, to reduce variance; models that reject a temperature setting, as many reasoning models do, run at the provider default. The temperature is recorded with every run. Three runs is a compromise between rigour and the cost of scoring a model on release day; AutomationBench 1.5 uses five [@zapier2026automationbench15]. Per-run results are stored so the spread is visible next to each mean.

**Suite.** All runs use suite v1, frozen on 17 December 2026. Each run record stores the test fingerprint, token counts, model time, prices, check outcomes and judge scores, and links to the n8n execution.

## 6. Results

**Results at a glance.** The headline is the Benchm8 score, from 0 to 1000, where higher is better: 1000 would mean every business case right at no token cost, and 0 every case wrong (Section 4.5). It weighs failed data and tool-use cases five times as heavily as missed Bongard problems, and takes a few points off for token spend.

- **Highest score:** Claude Opus 5.5, at 930, followed by GPT-6.2 Sol (924) and GPT-6.3 Astra (914). Their intervals overlap with each other and with DeepSeek V4.1 Flash's, so v1 cannot separate the top four. All three cost more per token than any low-cost model, but they fail fewer cases, and in the score the failures they avoid outweigh their extra token spend.
- **Best low-cost model:** DeepSeek V4.1 Flash, at 910, followed by Qwen4 35B (867) and Gemini 3.8 Flash (858). DeepSeek's interval overlaps all three leading frontier models'.
- **Most accurate:** GPT-6.3 Astra, at 91.5%, ahead of GPT-6.2 Sol (90.8%) and Claude Opus 5.5 (90.3%). Accuracy and score differ because the score weighs categories by their failure weights and deducts token cost.
- **Gemini 4 Carbon** is the strongest model on Bongard problems (90.4%) but ranks seventh (833): it is weaker on data (81.3%) and tool use (88.8%), which carry most of the score, and it has the second-highest token cost (0.083 USD per case).
- **Gemini 4 Neon** ranks ninth (789) despite 97.9% on tool use: it timed out on all three Payout reconciliation runs, which scored 0 and pulled its data accuracy down to 64.7%. Its token cost, 0.113 USD per case, is the highest measured, and still understated because those runs logged no tokens.
- **Cheapest tokens:** Gemini 3.5 Flash Lite, at 0.0007 USD per case, but it failed every tool-use case, so it scores lowest (163). Among models that worked, GPT-6 Luna is cheapest at 0.0008 USD per case.
- **No model solves the Bongard problems reliably,** even when the pictures are given as text: the best scores are 89.6% on pictures (GPT-6.3 Astra) and 92.4% on text (Gemini 4 Carbon), and the five weakest models score between 51% and 74% (Table 6). Only GPT-6.3 Astra labelled every problem correctly in all three runs, and even it lost credit on the stated rules.

Table 5 and Figure 2 give the full v1 results, as means over three runs. Table 6 splits the Bongard result into its visual and text forms.

| Rank | Model | $A_{\text{bongard}}$ $\uparrow$ | $A_{\text{data}}$ $\uparrow$ | $A_{\text{tooluse}}$ $\uparrow$ | $A$ $\uparrow$ | $\bar{c}$ (USD) $\downarrow$ | $\tilde{\tau}$ (s) | pass$^3$ $\uparrow$ | Score $S$ $\uparrow$ (95% CI) |
|---|-------------|-----|----|-----|---|-----|----|----|------------|
| 1 | claude-opus-5.5 | 80.8 | 91.7 | 98.5 | 90.3 | 0.0282 | 5.4 | 0.92 | **930** (908-946) |
| 2 | gpt-6.2-sol | 85.8 | 88.3 | 98.2 | 90.8 | 0.0074 | 3.1 | 0.94 | 924 (897-952) |
| 3 | gpt-6.3-astra | 89.5 | 86.4 | **98.6** | **91.5** | 0.0318 | 3.0 | **0.96** | 914 (881-947) |
| 4 | deepseek-v4.1-flash | 59.8 | **92.0** | 96.7 | 82.8 | 0.0057 | 19.5 | 0.81 | 910 (873-934) |
| 5 | qwen4-35b-a3b | 66.3 | 86.3 | 91.2 | 81.3 | 0.0012 | 14.5 | 0.67 | 867 (814-903) |
| 6 | gemini-3.8-flash | 86.3 | 91.5 | 81.1 | 86.3 | 0.0211 | 28.7 | 0.90 | 858 (813-895) |
| 7 | gemini-4-carbon | **90.4** | 81.3 | 88.8 | 86.8 | 0.0832 | 28.9 | 0.84 | 833 (729-906) |
| 8 | claude-haiku-5.5 | 55.1 | 73.2 | 94.6 | 74.3 | 0.0012 | 5.9 | 0.59 | 813 (732-878) |
| 9 | gemini-4-neon | 88.9 | 64.7 | 97.9 | 83.8 | 0.1131 | 45.5 | 0.89 | 789 (610-925) |
| 10 | gpt-6-luna | 65.9 | 57.9 | 91.3 | 71.7 | 0.0008 | 8.1 | 0.59 | 738 (663-820) |
| 11 | gemini-3.5-flash-lite | 52.8 | 25.4 | 0.0 | 26.1 | **0.0007** | 0.6 | 0.16 | 163 (127-212) |

: Benchm8 v1 results for eleven models, ranked by Benchm8 score (0-1000, higher is better), best first. Failure weights are 1 for Bongard and 5 for data and tool use, with $\lambda = 0$. $\uparrow$ marks columns where higher is better and $\downarrow$ columns where lower is better; the best value in each column with an arrow is in bold. Gemini 3.5 Flash Lite's short model time reflects empty answers, and Gemini 4 Neon's cost omits three timed-out runs that logged no tokens (see below). Model time $\tilde{\tau}$ is reported but not scored, and is not strictly comparable between models called directly and through OpenRouter (Section 7). Accuracies in %; $A_{\text{bongard}}$ is the mean of visual and text accuracy; $\bar{c}$ (token cost) and $\tilde{\tau}$ (model time) are per business case, as means of the category figures; intervals are clustered by test.

![Accuracy against token cost per business case for the eleven models. Cost runs from cheaper on the left to more expensive on the right, on a log scale, so equal distances mean equal multiples of cost. Vertical bars show 95% confidence intervals for accuracy; labels give each model's Benchm8 score (0-1000, higher is better). Models towards the top left are accurate and cheap. The vertical axis is plain accuracy $A$, with each category weighted equally, whereas the score weights data and tool use five times as heavily as Bongard, so vertical position does not order the scores. Token cost differs about 160-fold between models yet takes at most 31 points off any score.](figures/cost-accuracy.png){width=85%}

**Bongard problems are hard for most models.** Five of the eleven models, all low-cost, scored between 52% and 68% on the visual problems and between 51% and 74% on their text twins. The five frontier models and Gemini 3.8 Flash did better, at 82-90% visual and 80-92% text, but most still get 8% to 20% wrong. Only GPT-6.3 Astra labelled every problem correctly in all three runs, in both forms, and even it lost credit on the stated rules (89.6% visual, 89.3% text). On the visual problems the five weaker models solved at most 4 of the 10 in all three runs, against 9 or 10 for each of the other six. Because labels are scored above chance (Eq. 2), random guessing would earn only about 19% of the label credit, so these figures reflect real but limited rule finding. This matches the published finding that multimodal models struggle with synthetic Bongard problems [@malkinski2025reasoning; @wust2024wonderland]. Giving the same problems as drawing programs lifts Qwen4 35B and DeepSeek V4.1 Flash by 15 to 16 points, but none of the five weaker models reaches the stronger six.

| Model | Visual | Text | Gap | Gap 95% CI | Visual pass$^3$ | Text pass$^3$ |
|:------------------|--:|--:|--:|:-----------|--:|--:|
| claude-opus-5.5 | 81.8 | 79.7 | $+2.1$ | $-9.9$ to 14.5 | 0.9 | 0.7 |
| gpt-6.2-sol | 83.1 | 88.6 | $-5.5$ | $-14.4$ to 1.4 | 0.9 | 1.0 |
| gpt-6.3-astra | 89.6 | 89.3 | $+0.3$ | $-3.1$ to 4.2 | 1.0 | 1.0 |
| deepseek-v4.1-flash | 51.8 | 67.8 | $-16.0$ | $-43.2$ to 11.1 | 0.4 | 0.5 |
| qwen4-35b-a3b | 58.9 | 73.7 | $-14.8$ | $-31.6$ to $-2.3$ | 0.2 | 0.4 |
| gemini-3.8-flash | 85.0 | 87.5 | $-2.5$ | $-8.8$ to 4.2 | 0.9 | 0.9 |
| gemini-4-carbon | 88.4 | 92.4 | $-4.0$ | $-11.6$ to 1.7 | 0.9 | 1.0 |
| claude-haiku-5.5 | 53.9 | 56.3 | $-2.4$ | $-26.4$ to 23.4 | 0.3 | 0.3 |
| gpt-6-luna | 67.9 | 64.0 | $+3.9$ | $-23.1$ to 33.2 | 0.4 | 0.5 |
| gemini-4-neon | 87.2 | 90.7 | $-3.5$ | $-11.4$ to 2.7 | 0.9 | 1.0 |
| gemini-3.5-flash-lite | 54.8 | 50.9 | $+3.9$ | $-19.1$ to 29.4 | 0.2 | 0.4 |

: Bongard accuracy (%) on the ten visual problems and their text twins. The perception gap is visual minus text accuracy, in percentage points: a negative gap means the model did better when it could read the drawing programs than when it had to look at the pictures. Intervals come from the same bootstrap as Table 5, resampling problems.

**Perception or reasoning?** Table 6 compares each model's visual and text accuracy on the same ten problems. Only Qwen4 35B has a perception gap whose interval excludes zero, and with eleven intervals one such result could arise by chance: it scores 14.8 points higher on text, so seeing the panels costs it accuracy. DeepSeek V4.1 Flash points the same way, 16.0 points better on text, but its interval runs from $-43.2$ to $+11.1$ and includes zero. For the other nine models the gap is within 5.5 points of zero, including all five frontier models (Claude Opus 5.5 $+2.1$, GPT-6.2 Sol $-5.5$, GPT-6.3 Astra $+0.3$, Gemini 4 Carbon $-4.0$, Gemini 4 Neon $-3.5$). GPT-6.3 Astra, Gemini 3.8 Flash and both Gemini 4 models are strong in both forms, so their Bongard lead holds in text as well as pictures and looks like better rule finding. Ten problems is a thin base: one problem moves a model's accuracy by up to 10 points, which is why the weaker models' intervals are 29 to 56 points wide. A larger pool of problems is needed to confirm these readings.

**Ranking.** Claude Opus 5.5 has the highest score, 930 (95% interval 908-946), followed by GPT-6.2 Sol (924, 897-952), GPT-6.3 Astra (914, 881-947) and DeepSeek V4.1 Flash (910, 873-934). All four intervals overlap, so v1 does not separate them, and the order of the top three changes if Bongard failures are weighted like the others; Qwen4 35B (867) and Gemini 3.8 Flash (858) also overlap DeepSeek. Gemini 4 Carbon (833) has a wide interval (729-906) that reaches those of GPT-6.2 Sol, GPT-6.3 Astra and DeepSeek but not Claude Opus 5.5's. Claude Haiku 5.5 (813), Gemini 4 Neon (789) and GPT-6 Luna (738) trail, and Gemini 3.5 Flash Lite (163) is far behind. Gemini 4 Neon's interval (610-925) is the widest and overlaps every other model's except Flash Lite's, largely because its data score rests on one test it failed in every run. Claude Opus 5.5 leads although its token cost per case is five times DeepSeek's, because it fails so few weighted cases.

**Accuracy and the score disagree.** GPT-6.3 Astra is the most accurate model (91.5%) and the most reliable (pass$^3$ = 0.96), yet ranks third: its data accuracy (86.4%) is below Opus's and Sol's, and data carries a weight of 5, while its tokens take about 9 points off its score. GPT-6.2 Sol (90.8%) likewise ranks second to Claude Opus 5.5 (90.3%). Sol is stronger on Bongard problems (85.8% against 80.8%), which carry a weight of 1, and Opus on data (91.7% against 88.3%), which carries 5; Sol's lower token cost does not make up the difference. The same pattern ranks Gemini 4 Carbon seventh and Gemini 3.8 Flash sixth: both are strong on Bongard (90.4% and 86.3%), which carries the least weight, and Gemini 3.8 Flash's weak category is tool use (81.1%, against 89-99% for nine other models). Within Bongard alone Gemini 3.8 Flash beats DeepSeek at any failure weight above about 0.07, by Eq. (10); within tool use DeepSeek is both cheaper and more accurate, so it wins at every $h$. The ranking is therefore sensitive to the failure weights, which are provisional (Section 4.5): with all three set to 5, GPT-6.3 Astra leads (909, against 906 for GPT-6.2 Sol and 898 for Claude Opus 5.5) and DeepSeek V4.1 Flash falls from fourth to sixth. Gemini 4 Neon ranks ninth although it is strong on Bongard (88.9%) and tool use (97.9%): its data accuracy is 64.7%, because it timed out on all three Payout reconciliation runs (5-minute timeout, two retries, about 15 minutes each). Those runs scored 0, and data carries a weight of 5.

**Failures dominate the score.** Token cost per case ranges from 0.0007 USD (Gemini 3.5 Flash Lite) to 0.113 USD (Gemini 4 Neon, understated because its three timed-out runs logged no tokens), a factor of about 160, but costs at most 31 points of the 1000 (Gemini 4 Neon), 23 for Gemini 4 Carbon, 9 for GPT-6.3 Astra, 8 for Claude Opus 5.5 and 6 or fewer for every other model. Differences in score are mostly differences in accuracy weighted by $h$.

**Reliability.** pass$^3$ ranges from 0.16 to 0.96. GPT-6.3 Astra, GPT-6.2 Sol and Claude Opus 5.5 pass 0.96, 0.94 and 0.92 of cases in all three runs, Gemini 4 Neon 0.89 and Gemini 4 Carbon 0.84. Haiku and Luna both pass 0.59, against mean accuracies of 74.3% and 71.7%, so a fair share of their successes do not repeat. pass$^3$ can exceed accuracy, as for GPT-6.2 Sol (0.94 against 90.8%), because it ignores judged credit, which pulls accuracy down. Data cases were the most stable for the strongest low-cost models (DeepSeek and Gemini 3.8 Flash passed every data case in all three runs).

**Gemini 3.5 Flash Lite.** Flash Lite scored 0% on tool use: it returned an empty final answer in all 15 tool-use runs, after two to four model calls and usually fewer than 50 output tokens, consistent with empty or malformed tool calls through n8n's AI Agent node and OpenRouter. This looks like a provider or integration failure, so its tool-use result should not be read as a measure of the model's tool-use ability. It also scored 25.4% on data, so its low score does not rest on tool use alone. Its Benchm8 score is reported as measured, because a customer using the same route would see the same failures.

**Does Bongard track business accuracy?** Across the eleven models, the Spearman rank correlation between Bongard accuracy (visual and text combined) and mean business accuracy (data and tool use) is $\rho = 0.23$, and $-0.03$ with Flash Lite excluded because of its integration failure. By form, it is $\rho = 0.05$ for visual accuracy alone ($-0.13$ without Flash Lite) and $\rho = 0.28$ for text accuracy alone ($0.04$ without Flash Lite). With eleven models, no correlation short of about $|\rho| = 0.62$ (0.65 for ten) would be significant at the 5% level, so none of these is evidence either way. The hint that reasoning over text tracks business work better than reasoning over pictures fits the perception results above, but v1 is far too small to establish it, and it bears on Bongard's weight (Section 7).

## 7. Discussion and Limitations

**Choice of headline.** The Benchm8 score is one number with one stated value judgement, the failure weights $h$. Reliability, context length and safety were considered as further parts of it: reliability is reported as pass$^3$ next to the score instead, and context length and safety are not exercised enough by v1's tests to score fairly. Kapoor et al. recommend showing the cost-accuracy Pareto frontier rather than one number, because any fixed weighting embeds one buyer's preferences [@kapoor2025agents]. A single number is kept because it is what people quote. Figure 2 plots cost against accuracy next to the headline, and readers can change $h$ and $\lambda$ in the configuration and rescore without rerunning any model. The ranking depends strongly on $h$ (Table 3 and Section 6), so readers choosing a model for a specific workflow should set weights that match their own work and read the per-category results. An intermediate draft headlined the weighted failure cost $K$ in dollars per 1,000 outcomes; it was replaced because the failure weights are not measured costs, and a dollar figure implied a precision they do not have. An earlier draft used a 0-100 score that multiplied accuracy by an efficiency factor between fixed cost and speed limits; it was replaced because it valued accuracy and cost savings in ways no customer would, and capped slow, expensive models whatever their accuracy.

**Limitations.** Version 1 is small and early.

- *Coverage.* Twenty tests cover a slice of the work people give to AI agents and workflows, and one test can move a category score. Document extraction, long-context work and multi-agent handoffs are not covered.
- *Model selection.* Six low-cost models and five frontier models from three vendors are evaluated; other frontier and open-weight models come later.
- *Failure weights.* $h$ carries most of the score's weight, since token cost takes at most 31 points off any model (Section 6). The weights of 5 and 1 are made-up numbers that express how much a failure matters, not measured costs (Section 4.5), and the ranking of the top models depends on them: weighting Bongard failures at 5 puts GPT-6.3 Astra first and Claude Opus 5.5 third (Section 6). Failures are not equal: one weight per category ignores that a wrong payout reconciliation matters more than a mislabelled ticket, and that unnoticed failures matter more than noticed ones. Treating $1 - A_{i,r}$ as the chance a case needs fixing is also an approximation where judged answers score partially.
- *Category weights.* Bongard counts for a third of $A$ and 1/11 of the score, although it may partly measure perception (see *Visual scope*), and in v1 its association with business-task accuracy was weak and not significant (Section 6). What weight Bongard should carry is open.
- *Visual scope.* The Bongard category uses ten generated problems in one style (LOGO line drawings), and results may not transfer to photographs or documents. Abstract visual reasoning failures in vision-language models are mainly perceptual [@zhang2024visualdeductive], so the category may partly rank vision encoders rather than rule induction. The text twins and the judged rule statement help separate the two; in v1 the gap was clear for one model of eleven, and ten problems are too few to rule it out for the others.
- *Synthetic data.* Invented records are cleaner and more regular than real business data, so absolute accuracy is probably higher than in production [@wu2025tablebench].
- *In-context computation.* The data category gives the model no code tool. Customers can attach one, so the category may penalise models for a weakness that a workflow could route around.
- *Speed is not scored.* Model time is recorded and published but left out of the score ($\lambda = 0$). Claude Opus 5.5 and GPT-6.2 Sol run on their vendors' APIs and the others through OpenRouter, so model time is not strictly comparable between the two groups: the routed figure includes OpenRouter's routing and the chosen provider's load, and the direct figure does not. Latency on both routes also varies with load. Scoring speed is a candidate for v2.
- *Provider routing.* OpenRouter routes each call to one of several providers, which differ in speed and occasionally in quantisation, so speed partly reflects which provider served the call [@narayanan2023efficiency]. Recording or pinning the provider would reduce this.
- *Judges are also subjects.* The three judges are three of the frontier models under test. Vendor exclusion means none scores itself or its own vendor's models, but each frontier model is scored by its two direct competitors, and the low-cost models from those vendors are scored by the same panel. Judged credit is capped at 30% of a case, which limits how far this can move a ranking.
- *Judge bias.* Judges may favour long answers [@dubois2024lengthcontrolled] or text that resembles their own; if self-preference follows familiarity rather than authorship [@wataoka2024selfpreference], vendor exclusion misses models trained on a judge vendor's outputs. Vendor exclusion, the 30% cap and reference answers reduce but do not remove these effects, and vendors on the panel receive a noisier two-judge mean. Judge agreement with human grades has not yet been measured.
- *Timeouts.* Each model call times out after 5 minutes, with up to two retries. Gemini 4 Neon hit the limit on all three Payout reconciliation runs, about 15 minutes each, so they scored 0 and logged no tokens: its data accuracy partly measures how long it takes on a long input, and its token cost is understated. A longer timeout might raise its score; a workflow with the same timeout would see the same failures.
- *Provider defaults.* Models run at their provider's default settings, including reasoning effort. OpenRouter's default appears to run GPT-6.3 Astra with little or no reasoning, so its score and cost describe that setting, not the model at its strongest; a higher reasoning setting would likely cost more and might score differently.
- *Sampling and uncertainty.* Models that reject temperature 0 run at the provider default and may vary more between runs. Nondeterminism tracks provider load [@he2025nondeterminism], so runs made close together may understate variance. Three runs give a usable mean but only a rough estimate of reliability. Bootstrap intervals are approximate and probably too narrow (Section 4.6).
- *Calibration.* Tests were calibrated against low-cost models of the kind being ranked, with Claude Sonnet 5.5 as the reference at 90% or above and no held-out slice. Claude Opus 5.5, GPT-6.2 Sol, GPT-6.3 Astra and Gemini 4 Neon score 97.9-98.6% on tool use, so that category is near its ceiling for them, and a harder held-back slice is needed to separate frontier models.
- *Harness.* n8n's first-class Agents are not tested; v1 uses the AI Agent and Basic LLM Chain nodes. Tools return canned data and do not react to the model, so v1 does not test environments with reactive or shared state [@barres2026tau2bench].

**Future work.** Planned extensions are a harder held-back slice to separate frontier models, and more frontier and open-weight models; grounding the failure weights in customer data (Section 4.5); scoring speed, with an interactive profile where $\lambda > 0$; a business-record variant of rule induction (for example, inferring which invoices a finance team escalates); first-class Agents once they accept images on these providers; provider pinning; and judge calibration against a human-graded sample.

## 8. Conclusion

Benchm8 measures what a new model does for the processes people run in n8n. It tests three jobs an AI step performs in a workflow, runs every test through the nodes customers use, scores business cases strictly with deterministic checks and a capped cross-vendor judge panel, and headlines the Benchm8 score on a fixed 0-1000 scale: token cost per case plus failed cases counted at stated failure weights, measured against a model that fails everything. Because the score depends only on a model's own measurements and published constants, a newly released model can be priced, run against the current suite version and added to the table on release day without moving any other model's score.

## References

## Appendix A. Data and tool-use tests

The ten Bongard tests are drawn from the private pool described in Section 3.1 and are not described individually. Expected answers are omitted for all tests.

| Test | Category | Task |
|------------|------|----------------------------|
| campaign-stats | Data | 140 daily ad-campaign rows: compute return on ad spend per campaign, total spend and conversions, and flag campaigns whose cost per acquisition worsened |
| crm-leads | Data | 91 CRM leads with messy duplicate emails: deduplicate, list removed records, count by source and summarise |
| inventory-ledger-replay | Data | Replay 170 inventory events with duplicates, voids, transfers and a stock count to find the true stock position |
| payout-reconciliation | Data | Reconcile 84 multi-currency orders against 109 processor transactions, finding missing, duplicated, mismatched and refunded payments |
| sla-business-hours | Data | Compute support response times in business minutes across three time zones with holidays, and list SLA breaches |
| install-reschedule | Tool use | Reschedule an installation appointment, reserving stock and holding a slot; one calendar hold fails and the model must re-plan |
| invoice-reminders | Tool use | Draft collection reminders for overdue invoices to the right contacts, escalating enterprise accounts as tasks |
| meeting-scheduling | Tool use | Turn an email thread into one meeting with the right attendees, covering a colleague on leave and respecting time zones |
| refund-desk | Tool use | Work through a queue of eight refund requests against policy, issuing refunds, raising tasks or taking no action |
| renewals-sweep | Tool use | Sweep 26 paginated subscriptions due for renewal, sending emails, raising tasks and applying price uplifts |

: Data and tool-use tests in suite v1.
