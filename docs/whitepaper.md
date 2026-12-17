# Benchm8: A Benchmark for Evaluating Language Models in n8n AI Agents and Workflows

*Oli Morris, n8n. Version 1 draft, December 2026.*

## Abstract

Public benchmarks rank language models on general capability, but they do not tell a team whether a new model will run its business processes better, more cheaply or faster. Benchm8 is a benchmark built in n8n, a platform for AI agents and workflows, to answer that question. Version 1 contains 20 tests in three categories, plus a text twin for each Bongard problem, that mirror the jobs an AI step does inside a workflow: inferring a visual rule from examples (Bongard problems generated with NVIDIA's Bongard-LOGO), analysing batches of synthetic business records, and completing multi-step tasks with tools. Every test is an n8n workflow that calls the model under test through the same nodes customers use, with expected answers hidden in nodes the model never sees. Results are scored per business case, such as one refund or one reconciliation deliverable. Deterministic checks score each case all-or-nothing; a panel of LLM judges from three vendors, which never scores its own vendor's models, contributes at most 30% of a case's credit. Each model runs every test three times. Benchm8 reports accuracy, token cost, model time and three-run reliability, and headlines the all-in cost of 1,000 business outcomes: token cost plus the expected cost of a person fixing each failed case, with provisional failure costs of 5 USD for data and tool-use cases and 1 USD per Bongard problem. This figure depends only on a model's own measurements, so adding models never moves another model's score. Across six low-cost and three frontier models, the best result is Claude Opus 5.5, with the lowest all-in cost: 256 USD per 1,000 business outcomes (lower is better), ahead of GPT-6.2 Sol (280 USD) and the best low-cost model, DeepSeek V4.1 Flash (329 USD); the three intervals overlap. The frontier models cost the most per token but the least all-in, because they fail fewer cases. No model is near perfect on Bongard problems, even when they are given as text: the best text score is 88.6%.

## 1. Introduction

When a lab releases a model, the launch post reports scores on public benchmarks such as graduate-level science, competition mathematics and coding. These scores rank models on general capability. They do not answer the question an n8n customer asks on release day: *how will model X improve the AI agents and workflows I already run in n8n?*

Three properties of AI steps in production workflows make general leaderboards a poor guide. First, a workflow step can run thousands of times without anyone watching, so cost and latency matter as much as accuracy: a model three points more accurate but twenty times more expensive is usually the wrong choice for a step that runs on every inbound ticket. Most leaderboards report accuracy alone, or show cost and speed on a separate page, a practice Kapoor et al. criticise for agent benchmarks because it rewards needlessly costly systems [@kapoor2025agents]. Second, the harness matters. A model that performs well in a lab's own scaffold may fail when called through a platform's model, agent and tool nodes. Third, business tasks have a low tolerance for partial success: a refund issued to the right customer for the wrong amount still needs a person to fix it.

Benchm8 measures what a model does inside n8n. Each test is an n8n workflow modelled on work people hand to AI agents and workflows, every model is called through the same nodes, and the benchmark reports accuracy, cost and speed together with a headline in dollars: what an outcome costs once failures are paid for. This paper makes the following contributions:

- **A benchmark that runs in n8n.** Twenty tests in three categories (visual rule induction, data analysis, multi-step tool use) run as n8n workflows, through the same model, AI Agent and tool nodes customers use (Section 3).
- **Strict, mostly deterministic evaluation.** Business cases score all-or-nothing, deterministic checks carry at least 70% of every case's credit, and a cross-vendor judge panel scores the remainder against a reference answer, with no judge scoring its own vendor (Sections 4.1-4.3).
- **An all-in cost headline per business outcome.** The headline adds token cost per business case to the expected cost of a person fixing a failed case, with reader-adjustable failure costs. It has no fixed scale or ceiling, so a published score does not move as models are added (Section 4.5). Three-run reliability and confidence intervals accompany it (Section 4.6).
- **Fresh visual problems with text twins.** Bongard problems are generated from a private pool and rotated across suite versions, after classic problems showed signs of memorisation; each has a text twin that separates reasoning from perception (Section 3.1).
- **Versioned, fingerprinted tests.** Test workflows are frozen into a git repository with content hashes, and every run records the hash of the test it ran (Section 3.5).

## 2. Related Work

### 2.1 Business-task and agent benchmarks

The closest work is Zapier's AutomationBench, which asks agents to complete multi-app business workflows in a simulated company with 47 SaaS tools across sales, marketing, operations, support, finance and HR [@shepard2026automationbench; @zapierAutomationBenchRepo]. Scoring is deterministic on the final state of the simulated apps, with no LLM judge, and a task counts only if every assertion passes. Version 1.5 runs each task five times and counts only tasks solved on all five [@zapier2026automationbench15]. Artificial Analysis runs an independent version, AutomationBench-AA, on Zapier's private held-out set, with partial credit for objectives met and zero for any guardrail violation [@aaAutomationBenchAA]. $\tau$-bench evaluates agents that serve a simulated user under domain policies, compares the final database state with a goal state, and introduces pass$^k$, the probability that all $k$ trials succeed, as a reliability measure [@yao2024taubench]. The Berkeley Function Calling Leaderboard (BFCL) matches function calls against an answer key, largely by abstract syntax tree comparison [@patil2025bfcl]; an Epoch AI review found defects in 24 of 50 sampled tasks [@epoch2026bfclreview].

$\tau^2$-bench extends this to a telecom domain in which the user also acts on shared state [@barres2026tau2bench]. AppWorld simulates nine everyday apps with 457 APIs and scores 750 tasks with state-based unit tests that accept any valid solution path and also check for unintended changes [@trivedi2024appworld]. WorkArena evaluates web agents on 33 knowledge-work tasks in a hosted ServiceNow instance [@drouin2024workarena], and TheAgentCompany builds a simulated software company in which the best agent completed 30% of professional tasks autonomously [@xu2025theagentcompany]. AgentBench spans eight interactive environments and attributes most failures to poor long-term reasoning, decision-making and instruction following [@liu2024agentbench]. ToolBench, by contrast, calls over 16,000 live APIs and scores trajectories with an LLM judge [@qin2024toolllm]. GAIA withholds answers to 300 of its 466 questions for a leaderboard and designs each question to have a short, exactly checkable answer [@mialon2024gaia].

For data work, DA-Code gives agents a code sandbox over real datasets, where the best models reached 30.5% accuracy [@huang2024dacode]; InfiAgent-DABench converts open-ended analysis questions into closed-form answers so they can be checked without a judge [@hu2024infiagentdabench]; and TableBench finds a substantial gap between academic table benchmarks and industrial tabular reasoning [@wu2025tablebench].

These benchmarks share Benchm8's preference for deterministic, state-based checks. None runs in n8n's nodes, and none folds cost or speed into its score. AutomationBench asks whether an agent can finish a whole cross-app workflow without error; Benchm8 asks how much a model improves the AI steps inside workflows people already run, per dollar and per second.

### 2.2 Leaderboards and evaluation frameworks

The Artificial Analysis Intelligence Index averages pass@1 scores across nine evaluations of knowledge work, coding, science and general knowledge, with AutomationBench-AA at 5% weight [@aaIntelligenceMethodology]. It reports cost to run the index, output speed, time to first token and end-to-end time alongside, but not combined with, accuracy [@aaPerformanceMethodology]. LMArena (formerly Chatbot Arena) fits a Bradley-Terry model to blind pairwise human preferences [@chiang2024chatbotarena]; its scores are relative and move as models are added. HELM measures many scenarios on several metrics, including accuracy, calibration, robustness and efficiency, without a single trade-off score [@liang2023helm]. Kapoor et al. argue that agent evaluations should optimise cost and accuracy jointly and report the cost-accuracy Pareto frontier [@kapoor2025agents]. HELM's efficiency work shows that runtimes measured through black-box APIs conflate the model with the provider's serving stack and load [@narayanan2023efficiency]. Frameworks such as EleutherAI's lm-evaluation-harness [@biderman2024lessons; @eleutherHarnessRepo], the UK AI Security Institute's Inspect [@aisiInspect] and promptfoo [@promptfooAssertions] provide machinery for writing evaluations, including model-graded rubrics, but are tools rather than benchmarks of business work.

Table 1 summarises how these benchmarks relate to the question Benchm8 addresses.

| Benchmark | Scoring | Gap for an n8n customer |
|-------------|-----------|-----------|
| AutomationBench [@shepard2026automationbench] | Final-state checks; all assertions must pass | Zapier harness; no cost or speed in score |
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

**Why Benchm8 uses them.** Few-shot visual abstraction is where models are weakest, so the category separates models rather than letting them all pass. Many business processes start with images, such as receipts, scanned forms, product photos and screenshots in support tickets. All nine models in v1 accept images, so the category excludes none of them. ARC-AGI-2, the best-known current benchmark of few-shot rule induction, keeps private evaluation sets for the same contamination reasons [@chollet2025arcagi2]; Benchm8 uses Bongard problems instead because ARC tasks are grids that can be written as text, whereas business inputs such as receipts arrive as images, and because a generator gives an unlimited supply of fresh problems with known answers. The cost is that a visual test mixes perception with reasoning, which the text twins below address. Images also cost more tokens than text, which counts against a model in the cost figure, as it would for a customer.

**The Benchm8 test.** Each test shows the twelve-panel sheet and four new query panels. The model labels each query *left* or *right* and states the rule in words. The labels are checked automatically; the stated rule is scored by the judge panel (Section 4.2), because correct labels with a wrong rule usually mean luck or a shortcut.

**How the problems are generated.** All problems are generated with NVIDIA's Bongard-LOGO generator, released under the MIT licence [@nie2020bongardlogo; @nvlabsBongardLogoRepo], which draws each panel from a short program in the LOGO drawing language, so the rule is known exactly. Problems come from fresh random seeds; none is taken from the public Bongard-LOGO dataset, which may be in training data. Bongard-LOGO has three problem types: free-form shapes, basic shapes and abstract properties such as convexity or symmetry. Two changes were made to the generator. Stroke textures no longer differ between the two sides, removing a known shortcut in which texture gives away the side. Candidate problems with borderline panels, where a careful person could reasonably disagree with the label, are discarded. A pool of 100 problems was generated once and stored privately. Each suite version uses a fixed selection of ten, stratified across the three types, and later versions rotate in unused problems, so a model cannot benefit from having seen an earlier version. Bongard's original problems were tried during development and dropped: all six low-cost v1 models solved the ones tried, and Claude Sonnet 5.5 identified one by its number in Bongard's collection. This contrasts with low published scores on the same problems [@wust2024wonderland] and points to memorisation, since the classic problems and their solutions are widely published.

**Text twins.** Each Bongard problem also has a text twin: the same twelve panels and four queries, given as the LOGO drawing programs that produced them instead of as images. The twin keeps the rule and the answers, so the difference between a model's visual and text accuracy, the *perception gap*, estimates how much of its visual failure comes from seeing rather than reasoning. Programs could give the answer away, so three measures prevent it. Shape names and other identifiers are stripped, leaving only drawing steps and their numbers. Panel order is randomised, so position carries no signal. And programs are canonicalised (normalised start point, direction and step format), so that free-form shapes on the two sides cannot be told apart by comparing program text instead of working out the shape. The twin is scored exactly like the visual problem, and counts as a business case of its own. Bongard accuracy is the mean of the visual and text accuracies, and the perception gap is reported per model in Section 6 (Table 5).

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

**Versioning.** Tests are built and debugged as workflows in n8n, which also makes them easy to change. A freeze command copies every test workflow into a git repository and records a fingerprint for each: a SHA-256 hash, a short code that changes whenever the workflow's nodes or connections change. The set of frozen tests is a suite version. Every run records the fingerprint of the test it ran, and the runner refuses to run a test that has changed since it was frozen. Scores are compared only within a suite version, because a small change to one test's wording or checks can move scores by a few points; when the suite changes, models are rerun.

## 4. Evaluation

Benchm8 evaluates every answer at the level of the *business case*. Accuracy, cost and the headline are all expressed per case, so the headline reads as the cost of 1,000 business outcomes. Throughout this section, $r = 1, 2, 3$ indexes the three runs of a test, $t$ a test, $i$ a business case within a test and $g$ one of the three categories.

### 4.1 Business cases and checks

Wherever an answer has a right value (a total, a set of flagged rows, a tool called with the right email address) a deterministic check scores it, meaning plain code compares the answer with the expected value. Deterministic checks are free, instant, reproducible and auditable. A wrong or unreadable answer fails that check; a provider error fails every check and is recorded as an error.

Test $t$ contains $n_t$ business cases, and all cases in a test carry equal weight. Case $i$ has its own set of checks, $X_i$. Its credit in run $r$, written $u_{i,r}$, is 1 if every one of those checks passes and 0 otherwise:

$$
u_{i,r} = \begin{cases} 1 & \text{if every check in } X_i \text{ passes in run } r, \\ 0 & \text{otherwise.} \end{cases} \tag{1}
$$

In other words, a case is either done or not done; there is no credit for getting most of a refund right.

**Why strict cases.** Partial credit per check was used in the pilot and abandoned for two reasons. A business process done almost right is still wrong and needs a person to fix it, so scoring it at 80% overstates the model. Per-check credit also compressed scores: mid-range models landed between 90% and 100% on tool use because most checks were easy and the one discriminating check carried few points. AutomationBench applies the strict rule to a whole task [@shepard2026automationbench]. With five tests per category, whole-task pass or fail would put category scores in steps of 20 points and let one flaky check swing a result, so Benchm8 applies it per case. A model that handles three of four refunds still outscores one that handles none, and per-check results are stored so other groupings can be recomputed from the same data.

**Bongard labels above chance.** Each Bongard query label is a choice between left and right, so a model guessing at random expects half of the four labels right. A Bongard problem therefore earns label credit only for doing better than chance. If $\ell_r$ is the number of correct labels out of four in run $r$, the label credit is

$$
u^{\text{bongard}}_{r} = \max\!\left(0,\; \frac{\ell_r / 4 - 1/2}{1/2}\right). \tag{2}
$$

In other words, two correct labels (what guessing gives) earn nothing, three earn half credit and four earn full credit. The alternative, giving label credit only when the judged rule is correct, would make the automatic part of the score depend on the judges and was rejected for that reason.

### 4.2 The judge panel

Some answers have no single right form, such as a stated Bongard rule or a written summary of a data set. These are scored by a panel of three judge models, one each from Anthropic, OpenAI and Google. Each judge receives a rubric (a short list of criteria, such as "factual accuracy" or "key insight"), a reference answer written with the test, and the answer under test, and gives each criterion a mark from 0 to 3 (missing, partial, mostly there, complete).

**Judge biases.** LLM judges are useful but biased. They favour answers in certain positions, longer answers and answers from their own model family, while strong judges still agree with human preferences more than 80% of the time [@zheng2023judging]. Ye et al. catalogue twelve judge biases and find significant ones even in strong judges [@ye2025justice]. Length bias is large enough to change rankings: correcting for it raised AlpacaEval's correlation with Chatbot Arena from 0.94 to 0.98 [@dubois2024lengthcontrolled]. Models can recognise their own outputs and rate them higher [@panickssery2024self], although judges also favour text that is simply familiar to them, whoever wrote it [@wataoka2024selfpreference]. Even with a reference answer, only the largest judges align reasonably with humans, and they remain lenient [@thakur2025judging]. A panel of judges from different model families agrees with human judgements more closely than a single strong judge [@verga2024juries].

**How Benchm8 responds.** A panel from three vendors dilutes any single vendor's house style [@verga2024juries]. No judge scores a model from its own vendor, which removes self-preference, the bias most likely to distort a comparison of vendors; Anthropic, OpenAI and Google models are therefore scored by two judges and other models by three. A reference answer anchors each judge to what the test author meant [@thakur2025judging]. The four-level scale is a design judgement: each level has a plain meaning, which should make marks more consistent than a ten- or hundred-point scale, although this has not been tested for Benchm8's rubrics.

**The judge score.** Write $\mathcal{J}_r$ for the set of judges allowed to score run $r$ (the panel minus any judge from the subject model's vendor) and $|\mathcal{J}_r|$ for how many there are (two or three). Judge $k$ awards $s_k$ marks in total across the rubric, out of a maximum of $s_k^{\max}$ marks (3 per criterion). The judge score for the run is the average, across the eligible judges, of the share of available marks each judge awarded:

$$
\bar{q}_r = \frac{1}{|\mathcal{J}_r|} \sum_{k \in \mathcal{J}_r} \frac{s_k}{s_k^{\max}}. \tag{3}
$$

In other words, $\bar{q}_r$ is a number between 0 and 1: 1 means every eligible judge gave full marks on every criterion.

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

In other words, every case counts equally within a category, and every category counts for a third of the total, however many cases it holds. Tool use has 29 cases, data 24 and Bongard 20 (ten problems, each shown as a picture and as text), so weighting by case count alone would let tool use dominate; equal category weights tie each category's influence to a decision about what matters rather than to how many cases it happens to contain.

### 4.4 Cost and speed

**Cost.** A run's token cost is $c_r = t^{\text{in}}_r\,\pi^{\text{in}} + t^{\text{out}}_r\,\pi^{\text{out}}$, where $t^{\text{in}}_r$ and $t^{\text{out}}_r$ are the input and output tokens summed over every call to the model under test in that run, and $\pi^{\text{in}}$ and $\pi^{\text{out}}$ are the model's prices per token. Reasoning tokens count as output because providers bill them that way. A run of test $t$ produces $n_t$ business outcomes, so its cost per case is $c_r / n_t$, and the token cost per case for category $g$ is

$$
\bar{c}_g = \frac{\sum_{t \in g} \sum_{r=1}^{3} c_r}{\sum_{t \in g} 3\,n_t}. \tag{6}
$$

In other words, $\bar{c}_g$ is the total token bill for the category divided by the number of business cases it produced. The mean is used because cost adds up: an expensive outlier run is a real cost to a team running a workflow a thousand times. Prices are stored separately from token counts, so a model can be re-priced at a negotiated rate without being rerun.

**Speed.** A run's model time, $\tau_r$, is the total time spent waiting for the model across every call in that run, measured on the model node; time spent in tools is excluded. The speed figure for category $g$ is the median model time per case:

$$
\tilde{\tau}_g = \operatorname{median}\left(\frac{\tau_r}{n_t}\right), \tag{7}
$$

taken over the runs in the category, with each run counted once per case it holds. In other words, $\tilde{\tau}_g$ is the typical number of seconds the model takes per business case. The median damps a single slow response from a congested provider, as in Artificial Analysis's methodology [@aaPerformanceMethodology]. Model time alone is measured because simulated tools return instantly and real ones vary by service, and end-to-end time is used rather than time to first token, because a workflow waits for the whole answer before its next node runs. Measured time includes the serving provider's hardware and load as well as the model [@narayanan2023efficiency]; Section 7 discusses this.

### 4.5 Headline: all-in cost of a business outcome

The headline is the expected all-in cost of one business case: what the model charges in tokens, what waiting for it costs, and what a person spends fixing it when it fails. For each category,

$$
K_g = \bar{c}_g + \lambda\,\tilde{\tau}_g + (1 - A_g)\,h_g, \qquad K = \frac{K_{\text{bongard}} + K_{\text{data}} + K_{\text{tooluse}}}{3}. \tag{8}
$$

Here $h_g$ is the cost, in USD, of a person spotting and fixing one failed case in category $g$, and $\lambda$ is the cost, in USD, of one second of waiting. $1 - A_g$ is the expected share of cases that fail. In other words, the all-in cost of a case is its token cost, plus the cost of waiting for it, plus the chance it fails times what fixing a failure costs. Benchm8 publishes $1000K$, the all-in cost of 1,000 business outcomes in USD; lower is better.

**Why an all-in cost.** A score that rewards accuracy and efficiency separately has to decide how much a point of accuracy is worth against a cent of cost, and any such exchange rate is hard to justify. The all-in cost makes the exchange rate explicit and checkable: it is the cost of a failure, $h$. It also follows from the argument for strict cases: a process done almost right needs a person to fix it, so the headline charges for that person.

**Why the business case is the unit.** Cost and failure must be counted in the same unit for their sum to mean anything. A test is not a natural unit: the refund test holds eight requests and a Bongard test one problem, so a failure per test would charge the same for one wrong refund as for eight. Dividing run cost by the cases it produced and charging $h$ per failed case puts both terms on a per-outcome basis.

**Independence.** $K$ depends only on the model's own measurements and published constants. There is no fixed scale or ceiling, so adding a model never moves another model's score, and expensive frontier models are not squashed against a bound. Changing $h$ or $\lambda$ changes every model's $K$, but all inputs are stored, so any table can be recomputed for any setting.

**Default failure costs.** For data and tool-use cases $h = 5$ USD: about five minutes of an operations person's time at roughly 60 USD per hour fully loaded, enough to notice a failed case (a wrong refund, a bad lead, a missed SLA flag) and fix it by hand. A Bongard problem stands for sorting a handful of items by an unwritten rule, where an error is quicker to spot and correct, so $h_{\text{bongard}} = 1$ USD. Both values ignore failures nobody notices, which cost more, so they are conservative. They are provisional: further research is planned to ground $h$ in real support and operations cost data from n8n customers, and to consider per-test values and a higher cost for failures likely to go unnoticed.

**Default $\lambda = 0$.** Most AI steps in n8n workflows run unattended, so waiting costs little, and measured model time mixes the model with the provider's routing and load (Section 7). Speed is therefore published alongside the headline but left out of it by default. A profile with $\lambda > 0$, for chat or webhook steps where a person waits, may be published later. Readers can set their own $h$ and $\lambda$ on the leaderboard.

**Crossover failure cost.** For two models in one category with $\lambda = 0$, where model 1 is more accurate ($A_1 > A_2$) and more expensive ($\bar{c}_1 > \bar{c}_2$), the failure cost at which their all-in costs are equal is

$$
h^{*} = \frac{\bar{c}_1 - \bar{c}_2}{A_1 - A_2}. \tag{9}
$$

In other words, if a failure costs you more than $h^{*}$, the more accurate model is cheaper overall; if less, the cheaper model is. A model that is both cheaper and more accurate than another has the lower $K$ at every $h$.

**Worked example.** Table 2 applies Eq. (8) to four hypothetical models in a single category at three values of $h$. At the default, C has the lowest all-in cost: it is four points less accurate than D but 13 times cheaper per case. As $h$ rises, accuracy matters more, and at $h = 10$ USD the most accurate model, D, has the lowest $K$; the crossover between C and D is $h^{*} = (0.40 - 0.03)/(0.95 - 0.91) = 9.25$ USD. When failures are cheap, as in low-stakes tagging, cheaper models win. This is the intended behaviour: the ranking follows the cost of being wrong.

| Model | $A$ | Cost/case (USD) | $1000K$, $h = 2$ | $1000K$, $h = 5$ | $1000K$, $h = 10$ |
|---|---|----|----|----|----|
| A | 0.70 | 0.0003 | 600 | 1,500 | 3,000 |
| B | 0.82 | 0.002 | 362 | 902 | 1,802 |
| C | 0.91 | 0.03 | 210 | 480 | 930 |
| D | 0.95 | 0.40 | 500 | 650 | 900 |

: Worked example: all-in cost per 1,000 business outcomes (USD) for four hypothetical models in one category at three failure costs $h$, with $\lambda = 0$. Lower is better.

### 4.6 Reliability and uncertainty

**Reliability.** The mean accuracy is the right input to an expected cost, but a customer running a step unattended also needs to know how often it fails on the same input. Benchm8 reports pass$^3$, the share of business cases that pass in all three runs, following the pass$^k$ measure of $\tau$-bench [@yao2024taubench]. If $I_g$ is the set of cases in category $g$ and $|I_g|$ their number,

$$
\text{pass}^3_g = \frac{1}{|I_g|} \sum_{i \in I_g} u_{i,1}\,u_{i,2}\,u_{i,3}, \qquad \text{pass}^3 = \frac{\text{pass}^3_{\text{bongard}} + \text{pass}^3_{\text{data}} + \text{pass}^3_{\text{tooluse}}}{3}, \tag{10}
$$

where for a Bongard problem $u_{i,r} = 1$ only when all four labels are right. In other words, a case counts towards pass$^3$ only if the model got it right three times out of three. Judged answers are left out, and cases are matched across runs by their position in the test.

**Uncertainty.** Every published $A$ and $K$ carries a 95% confidence interval from a bootstrap: the scores are recomputed 10,000 times, each time drawing the tests of each category at random with replacement and keeping each test's three runs together, and the interval spans the middle 95% of the results. This reflects how much the score depends on which tests happen to be in the suite, and is preferred to a simple error bar over all runs, which would understate uncertainty on a benchmark this small [@bowyer2025clt]. With five tests in the data and tool-use categories, these intervals are approximate and likely too narrow; gaps between models that fall inside them should not be read as a ranking.

## 5. Experimental Setup

**Models.** Version 1 evaluates nine models (Table 3): six low-cost models, chosen to keep the cost of a full run low while the method settled, and the top model from each of Anthropic, OpenAI and Google. Prices are list prices retrieved on 17 December 2026, from OpenRouter for models routed through it and from the vendor's pricing page for Claude Opus 5.5 and GPT-6.2 Sol, and are stored as editable configuration.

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

: Models evaluated in v1, with the route each is called through, list prices on 17 December 2026 and the sampling temperature used.

**Judges.** The judge panel consists of anthropic/claude-opus-5.5, openai/gpt-6.2-sol and google/gemini-4-carbon, the same three frontier models that are also evaluated. Every Anthropic, OpenAI and Google model, including each frontier model, is scored by the two judges from the other vendors, so no model is ever scored by itself or by its own vendor; the DeepSeek and Qwen models are scored by all three.

**Harness.** Tests run as workflows on an n8n Cloud instance. The subject model is chosen by n8n's Model Selector node, which routes each run to one of four chat model nodes: the shared OpenRouter node, used by the six low-cost models and Gemini 4 Carbon, or the native Anthropic or OpenAI node, used by Claude Opus 5.5 and GPT-6.2 Sol so they run on the vendor's own API. GPT-6.2 Sol is called through OpenAI's Responses API. Gemini 4 Carbon runs through OpenRouter because n8n's native Gemini node could not pass the Bongard images, and because it leaves thinking tokens out of the reported usage, which would understate cost. Every route sends the same prompts through the same nodes, so differences come from the model and its provider rather than from the harness. Data tests call the model through n8n's Basic LLM Chain node. Bongard and tool-use tests use the AI Agent node; Bongard panels are passed as images from a Google Drive folder, and tool-use tools are n8n sub-workflows that return canned data. n8n's first-class Agents were considered and not used in v1: they currently treat the OpenRouter, DeepSeek and Alibaba providers as accepting no attachments, so images never reach the model, and they add roughly 20,000 tokens of system prompt per call, which would dominate the cost of a short task.

**Sampling and runs.** Each model runs each test three times, for 810 subject runs in total (9 models $\times$ 30 tests $\times$ 3 runs, counting the ten text twins as tests) plus judge calls; all 810 completed without errors. Each model is scored on 73 business cases per run: 20 Bongard cases (10 visual problems and their 10 text twins), 24 data cases and 29 tool-use cases. Failure costs are $h = 1$ USD for Bongard and 5 USD for data and tool use, with $\lambda = 0$ and a bootstrap of 10,000 resamples (seed 20261217). Hosted models vary between runs even at temperature 0: Atil et al. observed accuracy swings of up to 15% across repeated runs [@atil2025nondeterminism], and agentic trajectories diverge within the first few percent of tokens [@bjarnason2026randomness]. Temperature 0 is still requested where the model accepts it, to reduce variance; models that reject a temperature setting, as many reasoning models do, run at the provider default. The temperature is recorded with every run. Three runs is a compromise between rigour and the cost of scoring a model on release day; AutomationBench 1.5 uses five [@zapier2026automationbench15]. Per-run results are stored so the spread is visible next to each mean.

**Suite.** All runs use suite v1, frozen on 17 December 2026. Each run record stores the test fingerprint, token counts, model time, prices, check outcomes and judge scores, and links to the n8n execution.

## 6. Results

**Results at a glance.** The headline number is the all-in cost $1000K$: what 1,000 business outcomes cost in US dollars, counting both the model's token bill and the cost of a person fixing each case the model got wrong. Lower is better. Results for Gemini 4 Carbon are pending (Section 5).

- **Lowest all-in cost:** Claude Opus 5.5, at 256 USD per 1,000 business outcomes, with GPT-6.2 Sol close behind at 280 USD; their intervals overlap, so v1 cannot separate them. The frontier models cost the most per token but the least all-in, because they fail fewer cases and each avoided failure saves far more than the extra tokens cost.
- **Best low-cost model:** DeepSeek V4.1 Flash, at 329 USD, followed by Qwen4 35B (489 USD) and Gemini 3.8 Flash (522 USD). Its interval overlaps both frontier models'.
- **Most accurate:** GPT-6.2 Sol, at 90.8%, just ahead of Claude Opus 5.5 (90.3%). Among low-cost models Gemini 3.8 Flash is most accurate (86.3%), but it ranks below DeepSeek and Qwen on all-in cost because it fails more tool-use cases, where each failure costs 5 USD to fix.
- **Cheapest tokens:** Gemini 3.5 Flash Lite, at 0.0007 USD per case, but it failed every tool-use case, so it has the highest all-in cost (3,068 USD). Among models that worked, GPT-6 Luna is cheapest at 0.0008 USD per case.
- **No model is near perfect on Bongard problems,** even when the pictures are given as text: the best text score is 88.6% (GPT-6.2 Sol), and the five weakest models score between 51% and 74% (Table 5).

Table 4 and Figure 2 give the full v1 results; all figures are means over three runs, with Bongard accuracy taken as the mean of the visual problems and their text twins (Section 3.1). Table 5 splits the Bongard result into its two forms.

| Rank | Model | $A_{\text{bongard}}$ $\uparrow$ | $A_{\text{data}}$ $\uparrow$ | $A_{\text{tooluse}}$ $\uparrow$ | $A$ $\uparrow$ | $\bar{c}$ (USD) $\downarrow$ | $\tilde{\tau}$ (s) $\downarrow$ | pass$^3$ $\uparrow$ | $1000K$ (USD) $\downarrow$ (95% CI) |
|---|-------------|-----|----|-----|---|-----|----|----|------------|
| 1 | claude-opus-5.5 | 80.8 | 91.7 | **98.5** | 90.3 | 0.0282 | 5.4 | 0.92 | **256** (200-336) |
| 2 | gpt-6.2-sol | 85.8 | 88.3 | 98.2 | **90.8** | 0.0074 | 3.1 | **0.94** | 280 (175-378) |
| 3 | deepseek-v4.1-flash | 59.8 | **92.0** | 96.7 | 82.8 | 0.0057 | 19.5 | 0.81 | 329 (243-466) |
| 4 | qwen4-35b-a3b | 66.3 | 86.3 | 91.2 | 81.3 | 0.0012 | 14.5 | 0.67 | 489 (354-682) |
| 5 | gemini-3.8-flash | **86.3** | 91.5 | 81.1 | 86.3 | 0.0211 | 28.7 | 0.90 | 522 (385-687) |
| 6 | claude-haiku-5.5 | 55.1 | 73.2 | 94.6 | 74.3 | 0.0012 | 5.9 | 0.59 | 687 (447-983) |
| 7 | gpt-6-luna | 65.9 | 57.9 | 91.3 | 71.7 | 0.0008 | 8.1 | 0.59 | 960 (660-1,234) |
| 8 | gemini-3.5-flash-lite | 52.8 | 25.4 | 0.0 | 26.1 | **0.0007** | **0.6** | 0.16 | 3,068 (2,888-3,201) |
| - | gemini-4-carbon | *pending* | | | | | | | |

: Benchm8 v1 results for nine models, ranked by all-in cost in USD per 1,000 business outcomes, lowest (best) first ($h = 1$ USD for Bongard, 5 USD for data and tool use, $\lambda = 0$). $\uparrow$ marks columns where higher is better and $\downarrow$ columns where lower is better; the best value in each column is in bold. Gemini 4 Carbon is being re-run (Section 5) and is not yet ranked. Accuracies in %; $A_{\text{bongard}}$ is the mean of visual and text accuracy; $\bar{c}$ (token cost) and $\tilde{\tau}$ (model time) are per business case, as means of the category figures; intervals are clustered by test.

![Accuracy against token cost per business case for eight of the nine models (Gemini 4 Carbon pending). Cost runs from cheaper on the left to more expensive on the right, on a log scale, so equal distances mean equal multiples of cost. Bars show 95% confidence intervals; labels give each model's all-in cost in USD per 1,000 (1k) business outcomes (lower is better). The best models sit towards the top left: accurate and cheap. Token cost differs 40-fold between models, but at these prices failures, not tokens, drive the all-in cost.](figures/cost-accuracy.png){width=85%}

**Bongard problems are hard for every model.** This is one of v1's clearest findings. Five of the eight scored models scored between 52% and 68% on the visual problems and between 51% and 74% on their text twins. The two frontier models and Gemini 3.8 Flash did better, at 82-85% visual and 80-89% text, but even they get roughly one problem in eight wrong. On the visual problems the five weaker models solved at most 4 of the 10 in all three runs, against 9 for each of the other three. Because labels are scored above chance (Eq. 2), random guessing would earn only about 19% of the label credit, so these figures reflect real but limited rule finding. This matches the published finding that multimodal models struggle with synthetic Bongard problems [@malkinski2025reasoning; @wust2024wonderland]. Giving the same problems as drawing programs helps some models a little, but none of the five weaker models reaches the stronger three.

| Model | Visual | Text | Gap | Gap 95% CI | Visual pass$^3$ | Text pass$^3$ |
|:------------------|--:|--:|--:|:-----------|--:|--:|
| claude-opus-5.5 | 81.8 | 79.7 | $+2.1$ | $-9.9$ to 14.5 | 0.9 | 0.7 |
| gpt-6.2-sol | 83.1 | 88.6 | $-5.5$ | $-14.4$ to 1.4 | 0.9 | 1.0 |
| deepseek-v4.1-flash | 51.8 | 67.8 | $-16.0$ | $-43.2$ to 11.1 | 0.4 | 0.5 |
| qwen4-35b-a3b | 58.9 | 73.7 | $-14.8$ | $-31.6$ to $-2.3$ | 0.2 | 0.4 |
| gemini-3.8-flash | 85.0 | 87.5 | $-2.5$ | $-8.8$ to 4.2 | 0.9 | 0.9 |
| claude-haiku-5.5 | 53.9 | 56.3 | $-2.4$ | $-26.4$ to 23.4 | 0.3 | 0.3 |
| gpt-6-luna | 67.9 | 64.0 | $+3.9$ | $-23.1$ to 33.2 | 0.4 | 0.5 |
| gemini-3.5-flash-lite | 54.8 | 50.9 | $+3.9$ | $-19.1$ to 29.4 | 0.2 | 0.4 |
| gemini-4-carbon | *pending* | | | | | |

: Bongard accuracy (%) on the ten visual problems and their text twins. The perception gap is visual minus text accuracy, in percentage points: a negative gap means the model did better when it could read the drawing programs than when it had to look at the pictures. Intervals come from the same bootstrap as Table 4, resampling problems.

**Perception or reasoning?** Table 5 compares each model's visual and text accuracy on the same ten problems. Only Qwen4 35B has a perception gap whose interval excludes zero: it scores 14.8 points higher on text, so seeing the panels costs it accuracy. DeepSeek V4.1 Flash points the same way, 16.0 points better on text, but its interval runs from $-43.2$ to $+11.1$ and includes zero. For the other six scored models the gap is within about five points of zero, including both frontier models (Claude Opus 5.5 $+2.1$, GPT-6.2 Sol $-5.5$). Gemini 3.8 Flash is strong in both forms, so its Bongard lead looks like better rule finding, not only better vision. Ten problems is a thin base: one problem moves a model's accuracy by up to 10 points, which is why the weaker models' intervals are about 50 points wide. These readings are suggestive, and a larger pool of problems is needed to confirm them.

**Ranking.** Claude Opus 5.5 has the lowest all-in cost, 256 USD per 1,000 business outcomes (95% interval 200-336), followed by GPT-6.2 Sol (280, 175-378) and DeepSeek V4.1 Flash (329, 243-466). The three intervals overlap, so v1 does not separate them; Qwen4 35B (489) and Gemini 3.8 Flash (522) also overlap DeepSeek. Claude Haiku 5.5 (687), GPT-6 Luna (960) and Gemini 3.5 Flash Lite (3,068) trail, although Haiku's interval (447-983) reaches into the low-cost leaders'. The frontier models lead despite token costs up to five times DeepSeek's: Claude Opus 5.5 spends about 28 USD per 1,000 cases on tokens but fails so few cases that its failure cost is the lowest of any model.

**Accuracy and the headline disagree.** GPT-6.2 Sol is the most accurate model (90.8%) and the most reliable (pass$^3$ = 0.94), yet ranks second to Claude Opus 5.5 (90.3%). Sol is stronger on Bongard problems (85.8% against 80.8%), where a failure costs 1 USD, and Opus on data (91.7% against 88.3%), where a failure costs 5 USD; Sol's lower token cost does not make up the difference. Among low-cost models the same pattern ranks Gemini 3.8 Flash (86.3%) fifth: its weak category is tool use (81.1%, against 91-99% for six other models), and its strength is Bongard. Within Bongard alone it beats DeepSeek at any failure cost above about 0.07 USD, by Eq. (9); within tool use DeepSeek is both cheaper and more accurate, so it dominates at every $h$. The ranking is therefore sensitive to the per-category failure costs, which are provisional (Section 4.5).

**Failures dominate cost.** Token cost per case ranges from 0.0007 USD (Gemini 3.5 Flash Lite) to 0.028 USD (Claude Opus 5.5), a factor of 40, but contributes at most 28 USD to any model's $1000K$, 11% of Opus's and 4% or less for every other model. Differences in $K$ are mostly differences in accuracy weighted by $h$.

**Reliability.** pass$^3$ ranges from 0.16 to 0.94. The two frontier models pass 0.92 and 0.94 of cases in all three runs. Haiku and Luna both pass 0.59, against mean accuracies of 74.3% and 71.7%, so a fair share of their successes do not repeat. Data cases were the most stable for the strongest low-cost models (DeepSeek and Gemini 3.8 Flash passed every data case in all three runs).

**Gemini 3.5 Flash Lite.** Flash Lite scored 0% on tool use: it returned an empty final answer in all 15 tool-use runs, after two to four model calls and usually fewer than 50 output tokens, consistent with empty or malformed tool calls through n8n's AI Agent node and OpenRouter. This looks like a provider or integration failure rather than a measure of the model's tool-use ability, and its tool-use result should not be read as such. It also scored 25.4% on data. Its headline is reported as measured, because a customer using the same route would see the same failures.

**Does Bongard track business accuracy?** Across the eight scored models, the Spearman rank correlation between Bongard accuracy (visual and text combined) and mean business accuracy (data and tool use) is $\rho = 0.50$, and $0.25$ with Flash Lite excluded because of its integration failure. By form, it is $\rho = 0.14$ for visual accuracy alone ($0.00$ without Flash Lite) and $\rho = 0.67$ for text accuracy alone ($0.50$ without Flash Lite). With eight models, no correlation short of about $|\rho| = 0.74$ would be significant at the 5% level, so none of these is evidence either way. The hint that reasoning over text tracks business work better than reasoning over pictures fits the perception results above, but v1 is far too small to establish it, and it bears on Bongard's equal weight (Section 7).

## 7. Discussion and Limitations

**Choice of headline.** Reliability, context length and safety were considered as further pillars. Reliability is reported as pass$^3$ next to the headline rather than folded into it; context length and safety are not exercised enough by v1's tests to score fairly. Kapoor et al. recommend showing the cost-accuracy Pareto frontier rather than one number, because any fixed weighting embeds one buyer's preferences [@kapoor2025agents]. The all-in cost keeps a single number, which is what people quote, but makes its one value judgement explicit and in units a customer can check against their own operation: the cost of a failure, $h$. Figure 2 shows the frontier next to the headline, and the leaderboard lets readers set $h$ and $\lambda$. The ranking depends strongly on $h$ (Table 2), so readers choosing a model for a specific workflow should use their own failure cost and read the per-category results. An earlier draft used a 0-100 score that multiplied accuracy by an efficiency factor between fixed cost and speed limits; it was replaced because it valued accuracy and cost savings in ways no customer would, and capped slow, expensive models whatever their accuracy.

**Limitations.** Version 1 is small and early, and its results should be read with these limits in mind.

- *Coverage.* Twenty tests cover a slice of the work people give to AI agents and workflows, and one test can move a category score. Document extraction, long-context work and multi-agent handoffs are not covered.
- *Model selection.* Six low-cost models and one frontier model from each of three vendors are evaluated; other frontier and open-weight models come later.
- *Failure cost.* $h$ carries most of the headline's weight: in v1, token cost is at most 11% of any model's $K$ (Claude Opus 5.5) and 4% or less for the rest. The defaults of 5 USD and 1 USD are estimates, not measurements, and the ranking of the top models depends on them (Section 6). Failures are not equal in cost: one value per category ignores that a wrong payout reconciliation costs more than a mislabelled ticket, and that unnoticed failures cost more than noticed ones. Treating $1 - A_{i,r}$ as the chance a case needs fixing is also an approximation where judged answers score partially.
- *Category weights.* Bongard counts for a third of $A$ and of $K$, although it may partly measure perception, LOGO line drawings are far from receipts and forms, and in v1 its association with business-task accuracy was weak and not significant, negative for the visual problems and positive for the text twins (Section 6). The text twins (Section 3.1) begin to answer the perception question, but with ten problems only Qwen4 35B shows a clear perception gap; whether Bongard should keep equal weight is open.
- *Visual scope.* The Bongard category uses ten generated problems in one style (LOGO line drawings), and results may not transfer to photographs or documents. Abstract visual reasoning failures in vision-language models are mainly perceptual [@zhang2024visualdeductive], so the category may partly rank vision encoders rather than rule induction. The text twins and the judged rule statement help separate the two; in v1 the gap was clear for one model of eight scored, and ten problems are too few to rule it out for the others.
- *Synthetic data.* Invented records are cleaner and more regular than real business data, so absolute accuracy is probably higher than in production [@wu2025tablebench].
- *In-context computation.* The data category gives the model no code tool. Customers can attach one, so the category may penalise models for a weakness that a workflow could route around.
- *Direct and routed speed.* Claude Opus 5.5 and GPT-6.2 Sol run on their vendors' APIs, the others through OpenRouter, so model time is not strictly comparable between the two groups: the routed figure includes OpenRouter's routing and the chosen provider's load, and the direct figure does not.
- *Provider routing.* OpenRouter routes each call to one of several providers, which differ in speed and occasionally in quantisation, so speed partly reflects which provider served the call [@narayanan2023efficiency]. Recording or pinning the provider would reduce this.
- *Judges are also subjects.* The three judges are the three frontier models under test. Vendor exclusion means none scores itself or its own vendor's models, but each frontier model is scored by its two direct competitors, and the low-cost models from those vendors are scored by the same panel. Judged credit is capped at 30% of a case, which limits how far this can move a ranking.
- *Judge bias.* Judges may favour long answers [@dubois2024lengthcontrolled] or text that resembles their own; if self-preference follows familiarity rather than authorship [@wataoka2024selfpreference], vendor exclusion misses models trained on a judge vendor's outputs. Vendor exclusion, the 30% cap and reference answers reduce but do not remove these effects, and vendors on the panel receive a noisier two-judge mean. Judge agreement with human grades has not yet been measured.
- *Sampling and uncertainty.* Models that reject temperature 0 run at the provider default and may vary more between runs. Nondeterminism tracks provider load [@he2025nondeterminism], so runs made close together may understate variance. Three runs give a usable mean but only a rough estimate of reliability. Intervals clustered by test are reported, but with five tests in two categories they are approximate and probably too narrow [@bowyer2025clt].
- *Calibration.* Tests were calibrated against low-cost models of the kind being ranked, with Claude Sonnet 5.5 as the reference at 90% or above and no held-out slice. The frontier models now score close to that bar (90.3% and 90.8%), so the suite is near its ceiling for them: a harder held-back slice is needed to separate frontier models, and the suite will saturate and need harder tests.
- *Harness.* n8n's first-class Agents are not tested; v1 uses the AI Agent and Basic LLM Chain nodes. Tools return canned data and do not react to the model, so v1 does not test environments with reactive or shared state [@barres2026tau2bench].

**Future work.** Planned extensions are a harder held-back slice to separate frontier models, and more frontier and open-weight models; grounding $h$ in support and operations cost data from n8n customers, with per-category or per-test values and a higher cost for unnoticed failures; an interactive profile with $\lambda > 0$; a business-record variant of rule induction (for example, inferring which invoices a finance team escalates); first-class Agents once they accept images on these providers; provider pinning; and judge calibration against a human-graded sample.

## 8. Conclusion

Benchm8 measures what a new model does for the processes people run in n8n. It tests three jobs an AI step performs in a workflow, runs every test through the nodes customers use, scores business cases strictly with deterministic checks and a capped cross-vendor judge panel, and headlines the all-in cost of 1,000 business outcomes: token cost per case plus the expected cost of fixing failed cases. Because that cost depends only on a model's own measurements and published constants, a newly released model can be priced, run against the current suite version and added to the table on release day without moving any other model's score, by construction rather than by choice of anchors.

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
