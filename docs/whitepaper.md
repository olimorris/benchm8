# Benchm8: Measuring Language Models on Accuracy, Cost and Speed in n8n Workflows

*Oli Morris, n8n. Version 1 draft, December 2026.*

## Abstract

Public benchmarks rank language models on general capability, but they do not tell an automation team whether a new model will run its business processes better, more cheaply or faster. Benchm8 is a benchmark built to answer that question for n8n, a workflow automation platform. Version 1 contains 20 tests in three categories that mirror the jobs an AI step does inside a workflow: visual rule induction on Bongard problems generated with NVIDIA's Bongard-LOGO, execution and analysis over batches of synthetic business records, and multi-step tool use. Every test is an n8n workflow that calls the model under test through the same nodes customers use, with expected answers hidden in nodes the model never sees. Deterministic checks score each business case all-or-nothing; a cross-vendor panel of LLM judges, which never scores its own vendor's models, contributes at most 30% of a test's points. Each model runs every test three times. Benchm8 scores per business case (one refund, one reconciliation deliverable, one Bongard problem). It reports accuracy, token cost, model time and three-run reliability separately, and headlines the all-in cost of 1,000 business outcomes: token cost per case plus $(1 - A)\,h$, the expected cost of a person fixing a failed case, with provisional defaults of $h = 5$ USD for data and tool-use cases, 1 USD per Bongard problem and waiting time priced at zero. $K$ depends only on a model's own measurements and published constants, so adding models never moves another model's score. On six low-cost models, DeepSeek V4.1 Flash has the lowest all-in cost (356 USD per 1,000 outcomes); the most accurate model, Gemini 3.8 Flash, ranks third because of weaker tool use, and the top three intervals overlap.

## 1. Introduction

When a lab releases a model, the launch post reports scores on public benchmarks such as graduate-level science, competition mathematics and coding. These scores rank models on general capability. They do not answer the question an n8n customer asks on release day: *how will model X improve the business processes I already run in n8n?*

Three properties of workflow automation make general leaderboards a poor guide. First, automations run thousands of times without supervision, so cost and latency matter as much as accuracy: a model three points more accurate but twenty times more expensive is usually the wrong choice for a step that runs on every inbound ticket. Most leaderboards report accuracy alone, or show cost and speed on a separate page, a practice Kapoor et al. criticise for agent benchmarks because it rewards needlessly costly systems [@kapoor2025agents]. Second, the harness matters. A model that performs well in a lab's own scaffold may fail when called through a workflow platform's model, agent and tool nodes. Third, business tasks have a low tolerance for partial success: a refund issued to the right customer for the wrong amount still needs a person to fix it.

Benchm8 measures what a model does inside n8n. Each test is an n8n workflow modelled on work people automate, every model is called through the same nodes, and the benchmark reports accuracy, cost and speed together with a headline in dollars: what an outcome costs once failures are paid for. This paper makes the following contributions:

- **A workflow-native benchmark.** Twenty tests in three categories (visual rule induction, data execution and analysis, multi-step tool use) run as n8n workflows, through the same model, AI Agent and tool nodes customers use (Section 3).
- **Strict, mostly deterministic scoring.** Business cases score all-or-nothing, deterministic checks carry at least 70% of every test's points, and a cross-vendor judge panel scores the remainder against a reference answer, with no judge scoring its own vendor (Section 4.1).
- **An all-in cost headline per business outcome.** The headline adds token cost per business case to the expected cost of a person fixing a failed case, with reader-adjustable failure costs. It has no anchors, clamps or ceiling, so a published score does not move as models are added and frontier models are not squashed against a bound (Section 4.4). Chance-corrected labels, three-run reliability and test-clustered intervals accompany it (Sections 4.1 and 4.5).
- **Contamination-resistant visual problems with text twins.** Bongard problems are generated from a private pool with a modified Bongard-LOGO generator and rotated across suite versions, after classic problems showed signs of memorisation; each has a text twin that separates rule induction from perception (Sections 3.2-3.3).
- **Versioned, fingerprinted tests.** Test workflows are frozen into a git repository with content hashes, and every run records the hash of the test it ran (Section 3.6).

## 2. Related Work

### 2.1 Business-automation and agent benchmarks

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
| AA Intelligence Index [@aaIntelligenceMethodology] | Weighted pass@1 | Mostly not automation; trade-off left to reader |
| BFCL v4 [@patil2025bfcl] | Call matching against answer key | Tests the call, not the business outcome |
| $\tau$-bench [@yao2024taubench] | Final database state; pass$^k$ | Customer-service dialogue; no cost or speed |
| LMArena [@chiang2024chatbotarena] | Bradley-Terry on human votes | Preference, not correctness; relative scores |
| HELM [@liang2023helm] | Per-metric, per-scenario | Academic scenarios; no single trade-off |

: Benchmarks related to Benchm8 and the question each leaves open for an n8n customer. Evaluation frameworks (lm-evaluation-harness, Inspect, promptfoo) are omitted because they do not publish model comparisons.

### 2.3 Bongard problems and visual rule induction

Bongard problems originate in Mikhail Bongard's 1967 book on pattern recognition, translated into English in 1970 [@bongard1970; @wikipediaBongard]. Each problem shows six panels that satisfy a rule and six that break it, and the solver must state the rule. Hofstadter popularised them as close to "the core of 'pure' intelligence" [@hofstadter1979; quoted in @wikipediaBongard]. Bongard-LOGO generates thousands of problems from programs in the LOGO action language, so each concept is known by construction [@nie2020bongardlogo]. Bongard-HOI uses natural images of human-object interactions [@jiang2022bongardhoi]; Bongard-OpenWorld uses free-form real-world concepts, and its best approach reached about 64% against a 50% chance baseline [@wu2024bongardopenworld]. On Bongard's original 100 problems, the best model in Bongard in Wonderland, o1, solved 43, and models missed concepts humans find trivial, such as spirals [@wust2024wonderland]. Małkiński et al. found that multimodal LLMs struggle most on the classic synthetic problems, and that re-rendering them as real-world images (Bongard-RWR) does not close the gap, pointing to limits in abstract visual reasoning rather than drawing style [@malkinski2025reasoning]. Bongard-RWR+ scales this to 5,400 human-checked problems and finds that vision-language models recognise coarse concepts but struggle with fine-grained ones [@pawlonka2026rwrplus]. Visual reasoning failures are not specific to Bongard problems: on Raven's Progressive Matrices, vision-language models lag far behind their text reasoning, and the main failure is perceiving and separating the abstract patterns in the panels [@zhang2024visualdeductive]. ARC-AGI-2 is the best-known current benchmark of few-shot rule induction, with private evaluation sets to limit contamination [@chollet2025arcagi2]. Benchm8 uses Bongard problems rather than ARC grids because ARC tasks can be serialised as text, whereas business inputs such as receipts and forms arrive as images, and because the Bongard-LOGO generator gives an unbounded supply of fresh problems with known answers. On the solver side, Depeweg et al. treat a concept as a short program over visual primitives and induce it by Bayesian inference with pragmatic constraints [@depeweg2024solving].

### 2.4 LLM judges and benchmark saturation

LLM judges show position, verbosity and self-enhancement biases, while strong judges still agree with human preferences more than 80% of the time [@zheng2023judging]. Ye et al. catalogue twelve judge biases and find that strong judges still show significant biases on specific tasks [@ye2025justice]. Length bias is large enough to change rankings: correcting for it raised AlpacaEval's correlation with Chatbot Arena from 0.94 to 0.98 [@dubois2024lengthcontrolled]. Models can recognise their own outputs and rate them higher [@panickssery2024self], although Wataoka et al. find that judges favour low-perplexity text whether or not they wrote it, suggesting that self-preference is partly a preference for familiar text [@wataoka2024selfpreference]. Even with a reference answer, only the largest judges align reasonably with humans, and they remain lenient [@thakur2025judging]. Verga et al. show that a panel of judges from different model families agrees with human judgements more closely than a single strong judge [@verga2024juries]. Benchm8's judge design (Section 4.1) draws on these findings.

Static benchmarks lose their power to separate models as scores approach the ceiling and as items leak into training data; MMLU [@hendrycks2021mmlu] and GSM8K [@cobbe2021gsm8k] are widely cited examples. LiveBench responds by refreshing questions from recent sources and scoring only against objective ground truth [@white2025livebench]. Benchm8's generated problems, calibration and rotation (Sections 3.2-3.5) follow the same logic.

## 3. Benchmark Design

### 3.1 Task categories

Version 1 has three categories and 20 tests: ten Bongard problems, five data tests and five tool-use tests. The categories correspond to the three jobs an AI step most often does in an n8n workflow: infer a rule from examples and apply it, analyse or transform a batch of data, and act through tools. Appendix A lists the data and tool-use tests.

**Visual rule induction.** Each Bongard test shows six panels that follow a rule, six that do not, and four query panels. The model labels each query panel *left* or *right* and states the rule in words. The visual format was kept for three reasons. Few-shot visual abstraction is where models have been weakest (Section 2.3), so the category separates models rather than letting them all pass. Many business processes start with images, such as receipts, scanned forms, product photos and screenshots in support tickets. And all six models in v1 accept image input through OpenRouter, so the category excludes none of them. The cost is that a visual test mixes perception with reasoning; the judged rule statement shows what the model noticed and helps separate the two. Images also cost more tokens than text, which counts against a model in the cost score, as it would for a customer.

**Data execution and analysis.** The model receives roughly 80 to 200 synthetic records shaped like data in real n8n templates (orders, support tickets, leads, ad campaigns, inventory events) and must compute figures, flag rows that match a condition and summarise its findings. This is work people hand to a model instead of writing a Code node, typically as a single LLM call with no code tool. It therefore tests in-context computation: whether a model can compute over a batch without dropping or inventing rows. Data benchmarks that provide a code interpreter [@huang2024dacode; @hu2024infiagentdabench] measure a different skill. Batches are large enough to rule out inspection by eye and small enough to fit any current model's context window. Three of the five tests are multi-step challenges in which an early slip carries through: reconciling a payout report against orders, refunds and fees; computing support response times in business hours across three time zones with holidays; and replaying an inventory ledger to find the true stock position.

**Multi-step tool use.** The model receives a business task and a set of simulated tools (reading email, looking up contacts, creating tasks, scheduling meetings) and must call the right tools, in a workable order, with the right arguments. Tool-calling agents fail in ways single-call tests miss: the wrong tool, the right tool with a wrong argument, or a task abandoned halfway. The tools return canned data, so every run starts from the same state and the outcome can be checked exactly; live APIs would make scores depend on external state and the network. Checks include negative conditions, such as no refund for an ineligible request and no cancelled appointment, so a model that takes an unrequested action fails the case. In the hardest test, one calendar hold fails partway through, and the model must notice the failure and re-plan rather than report success.

### 3.2 Bongard problem generation

All Bongard problems are generated with NVIDIA's Bongard-LOGO generator, released under the MIT licence [@nie2020bongardlogo; @nvlabsBongardLogoRepo], run with fresh seeds. No problem comes from the public Bongard-LOGO dataset, which may be in training data. Bongard-LOGO defines three problem types: free-form shapes, basic shapes and abstract attributes such as convexity or symmetry. Two changes were made to the generator. Stroke textures no longer differ between the two sides, removing a known shortcut in Bongard-LOGO's free-form problems where texture gives away the side. Candidate problems with borderline panels, where a careful human could reasonably disagree with the label, are discarded.

A pool of 100 problems was generated once and stored privately; a manifest is kept in the repository with the generator fork. Each suite version uses a fixed selection of ten problems stratified across the three types, and later versions rotate in unused problems from the pool. Generation gives exact answers, a large pool at low cost and control over the type mix. Keeping the pool private prevents leakage into training data, and rotation means a model cannot benefit from having seen an earlier version. A fixed selection per version keeps scores comparable; sampling problems per run would add problem-to-problem variance to every comparison.

Bongard's original problems were tried during development and dropped. All six v1 models solved the ones tried, and Claude Sonnet 5.5 identified one by its number in Bongard's collection. This contrasts with low published scores on the same problems [@wust2024wonderland] and points to memorisation: the classic problems and their solutions are widely published, so a score on them measures recall as much as reasoning.

### 3.3 Text twins

A visual Bongard test mixes perception with rule induction, and failures of vision-language models on abstract visual puzzles are mainly perceptual [@zhang2024visualdeductive]. Each Bongard problem therefore has a text twin: the same twelve panels and four queries, presented as the LOGO action programs that drew them instead of as images. The twin keeps the concept and the answer, so the difference between a model's visual and text scores, the *perception gap*, estimates how much of its visual failure comes from seeing rather than reasoning.

Programs leak more than pictures, so three measures stop the twin from giving the answer away. Shape names and other identifiers are stripped, leaving only drawing actions and parameters. Panel order is randomised, so position carries no signal. And programs are canonicalised (normalised start point, direction and step representation), so that free-form shapes on the two sides cannot be told apart by comparing program strings rather than by working out the shape concept. The twin is scored exactly like the visual problem, as one case with chance-corrected labels and a judged rule. Once the twins have run, $A_{\text{bongard}}$ is the mean of the visual and text accuracies, and the perception gap is reported per model.

> **TODO (Oli): text twins are being built and run on 17 December 2026; add their accuracies and the perception gap to Table 4 and Section 6.**

### 3.4 Test construction and hidden answers

**Synthetic data.** All records, emails and contacts in the data and tool-use categories are invented for the test. Real customer data cannot be used for privacy reasons, public datasets are likely in training data, and anonymised real data carries re-identification risk and still leaks the structure of real businesses. The cost is realism, discussed in Section 7.

**Hidden answers.** Each test is a workflow that stores its expected answers in nodes the model never sees. The model receives only the task; the workflow grades the answer and emits a structured result containing every check outcome, the points scored and, where applicable, the answer passed to the judges.

**Business cases.** Each test is divided into business cases. In tool use a case is one lead, one refund or one ticket; in the data category a case is one deliverable, such as a reconciliation's list of unmatched payments; a Bongard problem is one case. A case earns credit only if every check in it passes, cases in a test carry equal weight, and credit adds across cases (Section 4.1).

### 3.5 Calibration

A test earns its place only if it separates models. In the pilot, most low-cost models scored close to 100% on the first tool-use tests, which is saturation in miniature. Each test must now meet two conditions before a suite version is frozen: a strong reference model, Claude Sonnet 5.5, scores at least 90%, showing the task is solvable from what the model is given and the checks do not penalise valid answers; and low-cost models spread out rather than clustering at either end. Tests that failed the second condition were replaced with the challenge tests described in Section 3.1. Calibrating against today's models ties the suite's difficulty to them, so tests will saturate again and need replacing.

### 3.6 Versioning

Tests are built and debugged as workflows in n8n, which also makes them easy to change. A freeze command snapshots every test workflow into a git repository and records a fingerprint for each: a SHA-256 hash of the workflow's nodes and connections, ignoring canvas positions. The set of frozen tests is a suite version. Every run records the fingerprint of the test it ran, and the runner refuses to run a test whose live fingerprint differs from the frozen one. Scores are compared only within a suite version, because a small change to one test's wording or checks can move scores by a few points; when the suite changes, models are rerun. Freezing from n8n to git keeps authoring in n8n while giving git's history and review, and content hashes catch silent edits that a manually bumped version label would miss.

## 4. Scoring

The unit of scoring is the *business case*: one refund handled, one lead qualified, one reconciliation deliverable, one Bongard problem. Accuracy, cost and the headline are all expressed per case, so the headline reads as the cost of 1,000 business outcomes.

### 4.1 Accuracy

Wherever an answer has a right value (a total, a set of flagged rows, a tool called with the right email address) a deterministic check scores it. Deterministic checks are free, instant, reproducible and auditable. A wrong or unparseable answer fails that check; a provider error fails every check and is recorded as an error.

**Business cases.** A test $t$ has $n_t$ business cases, and all cases in a test carry equal weight. In tool use each case is one item of work (a lead, a refund, a ticket); in the data category checks are grouped into the deliverables a person would act on as a whole, such as the list of SLA breaches or the set of unmatched payments, giving 24 data cases across five tests; a Bongard problem is one case. Case $i$ has a set of checks $X_i$, and its deterministic credit in run $r$ is strict:

$$
u_{i,r} = \mathbf{1}\!\left[\,\text{every } x \in X_i \text{ passes in run } r\,\right]. \tag{1}
$$

**Strict cases.** Partial credit per check was used in the pilot and abandoned for two reasons. A business process done almost right is still wrong and needs a person to fix it, so scoring it at 80% overstates the model. Per-check credit also compressed scores: mid-range models landed between 90% and 100% on tool use because most checks were easy and the one discriminating check carried few points. AutomationBench applies the strict rule per task [@shepard2026automationbench]. With five tests per category, whole-task pass/fail would put category scores in steps of 20 points and let one flaky check swing a result, so Benchm8 applies it per case. A model that handles three of four refunds still outscores one that handles none, and per-check results are stored so other groupings can be recomputed from the same data.

**Chance-corrected Bongard labels.** Each Bongard query label is a binary choice, so a model that guesses at random expects half the labels right. A Bongard case therefore earns label credit only above chance. With $\ell_r$ of $L = 4$ labels correct in run $r$,

$$
u^{\text{bongard}}_{r} = \max\!\left(0,\; \frac{\ell_r / L - 1/2}{1/2}\right), \tag{2}
$$

so two correct labels earn nothing, three earn $1/2$ and four earn full credit. The alternative, awarding label credit only when the judged rule is correct, would make the deterministic part of the score depend on the judges and was rejected for that reason.

**Judge panel.** Some answers have no single right form, such as a stated Bongard rule or a written summary. These are scored by three judge models, one each from Anthropic, OpenAI and Google. Each judge receives a rubric, a reference answer written with the test and the answer under test, and scores each criterion from 0 to 3. Let $K_r$ be the eligible judges, namely the panel minus any judge from the subject model's vendor. If judge $k$ awards $s_k$ of a possible $m_k$, the judge fraction is

$$
\bar{q}_r = \frac{1}{|K_r|} \sum_{k \in K_r} \frac{s_k}{m_k}. \tag{3}
$$

A test with $P$ deterministic points and $J$ judge points gives the judge a weight $w_t = J/(P + J)$, capped at 0.3, and that weight applies to every case in the test. The accuracy of case $i$ in run $r$ is

$$
A_{i,r} = (1 - w_t)\,u_{i,r} + w_t\,\bar{q}_r, \qquad w_t = \frac{J}{P + J} \le 0.3. \tag{4}
$$

Each design element addresses a known judge weakness (Section 2.4). A panel from three vendors dilutes any single vendor's house style, following evidence that cross-family panels agree more closely with humans than a single judge [@verga2024juries]. Excluding a judge from its own vendor removes self-preference, the bias most likely to distort a leaderboard of vendors; Anthropic, OpenAI and Google models therefore receive a two-judge mean, which is slightly noisier. A reference answer anchors the judge to the test author's intent [@thakur2025judging]. The coarse four-point scale (missing, partial, mostly there, complete) is a design judgement: each level has a plain meaning, which should make marks more consistent than on a ten- or hundred-point scale, although this has not been tested for Benchm8's rubrics. The 0.3 cap in Eq. (4) bounds the influence of the least reproducible part of the pipeline: at least 70% of every case's credit comes from checks that give the same result on every rerun. A 50% cap would allow richer open-ended tasks and was rejected for that reason. In a Bongard problem the stated rule carries $w_t = 1.5/5.5 \approx 27\%$; it is judged because correct labels with a wrong rule usually indicate luck or a shortcut.

**Aggregation.** Category accuracy $A_g$ is the mean of $A_{i,r}$ over every case in every run of category $g$, so cases weigh equally within a category. Overall accuracy is the mean of the three category accuracies:

$$
A_g = \frac{\sum_{t \in g} \sum_{r} \sum_{i=1}^{n_t} A_{i,r}}{\sum_{t \in g} \sum_{r} n_t}, \qquad A = \frac{1}{3} \sum_{g \in \{\text{bongard},\, \text{data},\, \text{tooluse}\}} A_g. \tag{5}
$$

Weighting categories equally ties each category's weight to a decision about what matters rather than to how many tests or cases it holds: tool use has 29 cases, data 24 and Bongard 10, and none of them dominates.

### 4.2 Cost

For a run with $t_{\text{in}}$ input and $t_{\text{out}}$ output tokens, summed over every call to the model under test, at per-token prices $\pi_{\text{in}}$ and $\pi_{\text{out}}$, the run cost is $c_r = t_{\text{in}}\,\pi_{\text{in}} + t_{\text{out}}\,\pi_{\text{out}}$. Reasoning tokens count as output because providers bill them that way. A run of test $t$ produces $n_t$ business outcomes, so its token cost per case is $c_r / n_t$, and the category's token cost per case is

$$
\bar{c}_g = \frac{\sum_{t \in g} \sum_{r} c_r}{\sum_{t \in g} \sum_{r} n_t}. \tag{6}
$$

The mean is used because cost adds up: an expensive outlier run is a real cost to a team running a workflow a thousand times. Prices are stored separately from token counts, so a model can be re-priced at a negotiated rate without being rerun.

### 4.3 Speed

For a run, $\tau_r$ is the sum of execution times of every call to the model under test, measured on the model node; time spent in tools is excluded. Speed is reported two ways: the median model time per run, and the median model time per case, $\tilde{\tau}_g$, the median of $\tau_r / n_t$ with each run weighted by its number of cases. Model time alone is measured because simulated tools return instantly and real ones vary by service. Measured time includes the serving provider's hardware and load as well as the model [@narayanan2023efficiency]; Section 7 discusses this. The median damps a single slow response from a congested provider, as in Artificial Analysis's performance methodology [@aaPerformanceMethodology], and is taken within a category, where runs are alike. End-to-end model time is used rather than time to first token or tokens per second, because a workflow waits for the whole answer before its next node runs.

### 4.4 Headline: all-in cost of a business outcome

The headline is the expected all-in cost of one business case: what the model charges, what waiting for it costs, and what a person spends fixing it when it fails. Per category,

$$
K_g = \bar{c}_g + \lambda\,\tilde{\tau}_g + (1 - A_g)\,h_g, \qquad K = \frac{1}{3} \sum_g K_g, \tag{7}
$$

where $h_g$ is the cost of a person spotting and fixing one failed case in category $g$ and $\lambda$ is the cost of one second of waiting. Benchm8 publishes $1000K$, the all-in cost per 1,000 business outcomes in USD; lower is better. $K$ is the mean of the category figures rather than Eq. (7) applied to averaged inputs, because $h$ differs by category.

**Why replace an accuracy-efficiency score.** An earlier design multiplied accuracy by an efficiency factor built from log-scaled cost and speed between fixed anchors (Appendix B). It had three defects. Accuracy entered linearly, although the cost of failure does not: going from 82% to 95% accuracy cuts failures 3.6-fold but was worth only 13 points. Log-scaled cost rewarded savings worth nothing in dollars: cutting cost from 0.0003 to 0.003 USD counted as much as 0.04 to 0.40 USD, and a single human fix costs more than either. And the anchors and clamps, chosen with low-cost models in view, pinned slow, expensive frontier models near the floor of the efficiency factor, so a 95%-accurate reasoning model could not score much above 70. The design also made the strict-case argument of Section 4.1, that a process done almost right needs a person to fix it, without ever charging for that person. Eq. (7) charges for it directly.

**Why the business case is the unit.** Cost and failure must be counted in the same unit for their sum to mean anything. A test is not a natural unit: the refund test holds eight requests and a Bongard test one problem, so a failure per test would charge the same for one wrong refund as for eight. Dividing run cost by the cases it produced and charging $h$ per failed case puts both terms on a per-outcome basis.

**Independence by construction.** $K$ depends only on the model's own measurements and published constants. There are no anchors, clamps or ceiling, so adding a model never moves another model's score, and frontier models are not squashed against a bound. Changing $h$ or $\lambda$ changes every model's $K$, but all inputs are stored, so any table can be recomputed for any setting.

**Default failure costs.** For data and tool-use cases $h = 5$ USD: about five minutes of an operations person's time at roughly 60 USD per hour fully loaded, enough to notice a failed case (a wrong refund, a bad lead, a missed SLA flag) and fix it by hand. A Bongard problem stands for sorting a handful of items by an unwritten rule, where an error is quicker to spot and correct, so $h_{\text{bongard}} = 1$ USD. Both values ignore failures nobody notices, which cost more, so they are conservative. They are provisional: further research is planned to ground $h$ in real support and operations cost data from n8n customers, and to consider per-test values (a wrong payout reconciliation costs more than a mislabelled ticket) and a higher cost for failures likely to go unnoticed.

**Default $\lambda = 0$.** Most n8n AI steps run unattended, so waiting costs little, and measured model time mixes the model with OpenRouter's provider routing and load (Section 7). Speed therefore remains a published pillar but does not enter the default headline. An interactive profile with $\lambda > 0$, for chat or webhook steps where a person waits, may be published later.

**Reader-adjustable constants.** Benchm8 is aimed at a customer choosing a model for their own workflow or agent, whose failure cost and tolerance for waiting may differ from the defaults. The published table uses the defaults; the leaderboard lets readers set their own.

**Crossover failure cost.** For two models in one category with $\lambda = 0$, where model 1 is both more accurate and more expensive, the failure cost at which they tie is

$$
h^{*} = \frac{\bar{c}_1 - \bar{c}_2}{A_1 - A_2}. \tag{8}
$$

A reader whose failures cost more than $h^{*}$ should prefer the more accurate model. A model that is both cheaper and more accurate than another has the lower $K$ at every $h$.

**Worked example.** Table 2 applies Eq. (7) to four hypothetical models in a single category at three values of $h$. At the default, C has the lowest all-in cost: it is four points less accurate than D but 13 times cheaper per case. As $h$ rises, accuracy matters more, and at $h = 10$ USD the most accurate model, D, has the lowest $K$; the crossover between C and D is $h^{*} = (0.40 - 0.03)/(0.95 - 0.91) = 9.25$ USD. When failures are cheap, as in low-stakes tagging, cheaper models win. This is the intended behaviour: the ranking follows the cost of being wrong.

| Model | $A$ | Cost/case (USD) | $1000K$, $h = 2$ | $1000K$, $h = 5$ | $1000K$, $h = 10$ |
|---|---|----|----|----|----|
| A | 0.70 | 0.0003 | 600 | 1,500 | 3,000 |
| B | 0.82 | 0.002 | 362 | 902 | 1,802 |
| C | 0.91 | 0.03 | 210 | 480 | 930 |
| D | 0.95 | 0.40 | 500 | 650 | 900 |

: Worked example: all-in cost per 1,000 business outcomes (USD) for four hypothetical models in one category at three failure costs $h$, with $\lambda = 0$. Lower is better.

**Alternatives considered.** Keeping a multiplier but measuring accuracy on an error scale, such as $-\log_{10}(1 - A)$, would make each halving of errors count equally, but it leaves the anchor and clamp problems on the efficiency side. Cost per correct answer, $\bar{c}/A$, has no place for the cost of failures and is unbounded as accuracy approaches zero.

### 4.5 Reliability and uncertainty

The mean accuracy is the right input to an expected cost, but a customer running a step unattended also needs to know how often it fails on the same input. Benchm8 reports pass$^3$, the share of business cases that pass deterministically in all three runs, averaged over categories:

$$
\text{pass}^3_g = \frac{1}{|I_g|} \sum_{i \in I_g} \prod_{r=1}^{3} \mathbf{1}\!\left[\,\text{case } i \text{ passes in run } r\,\right], \qquad \text{pass}^3 = \frac{1}{3} \sum_g \text{pass}^3_g, \tag{9}
$$

where $I_g$ is the set of cases in category $g$ and a Bongard case passes only with all four labels right. This follows the pass$^k$ measure of $\tau$-bench [@yao2024taubench]. Cases are matched across runs by position, because check names embed the model's answer.

Every published $A$ and $K$ carries a 95% percentile interval from a seeded bootstrap of 10,000 resamples that draws tests with replacement within each category, keeping a test's runs together, rather than a normal-approximation error bar over all runs [@bowyer2025clt]. Accuracy and cost come from the same draw, so the interval on $K$ reflects their correlation. With five tests in the data and tool-use categories, these intervals are approximate and likely too narrow; gaps between models that fall inside them should not be read as a ranking.

## 5. Experimental Setup

**Models.** Version 1 evaluates six low-cost models, chosen to keep the cost of a full run low while the method settles (Table 3). Prices are OpenRouter list prices retrieved on 17 December 2026 and stored as editable configuration.

| Model (OpenRouter ID) | Input (USD/M tokens) | Output (USD/M tokens) | Temperature |
|--------------|-------|-------|-----|
| anthropic/claude-haiku-5.5 | 0.10 | 0.50 | default |
| openai/gpt-6-luna | 0.10 | 0.50 | default |
| google/gemini-3.8-flash | 0.825 | 4.125 | 0 |
| google/gemini-3.5-flash-lite | 0.30 | 2.50 | 0 |
| deepseek/deepseek-v4.1-flash | 0.05 | 0.48 | 0 |
| qwen/qwen4-35b-a3b | 0.02 | 0.15 | 0 |

: Models evaluated in v1, with OpenRouter list prices on 17 December 2026 and the sampling temperature used.

**Judges.** The judge panel consists of anthropic/claude-opus-5.5, openai/gpt-6.2-sol and google/gemini-4-carbon. Haiku, GPT-6 Luna and both Gemini models are each scored by the two judges from other vendors; the DeepSeek and Qwen models are scored by all three.

**Harness.** Tests run as workflows on an n8n Cloud instance. Every model is called through OpenRouter via a single shared OpenRouter chat model node, so differences come from the model and its provider rather than from the harness. Data tests call the model through n8n's Basic LLM Chain node. Bongard and tool-use tests use the AI Agent node; Bongard panels are passed as images from a Google Drive folder, and tool-use tools are n8n sub-workflows that return canned data. n8n's first-class Agents were considered and not used in v1: they currently treat the OpenRouter, DeepSeek and Alibaba providers as accepting no attachments, so images never reach the model, and they add roughly 20,000 tokens of system prompt per call, which would dominate the cost of a short task.

**Sampling and runs.** Each model runs each test three times, for 360 subject runs in total (6 models $\times$ 20 tests $\times$ 3 runs) plus judge calls; all 360 completed without errors. Each model is scored on 63 business cases per run: 10 Bongard problems, 24 data cases and 29 tool-use cases. Failure costs are $h = 1$ USD for Bongard and 5 USD for data and tool use, with $\lambda = 0$ and a bootstrap of 10,000 resamples (seed 20261217). Hosted models vary between runs even at temperature 0: Atil et al. observed accuracy swings of up to 15% across repeated runs [@atil2025nondeterminism], and agentic trajectories diverge within the first few percent of tokens [@bjarnason2026randomness]. Temperature 0 is still requested where the model accepts it, to reduce variance; models that reject a temperature setting, as many reasoning models do, run at the provider default. The temperature is recorded with every run. Three runs is a compromise between rigour and the cost of scoring a model on release day; AutomationBench 1.5 uses five [@zapier2026automationbench15]. Per-run results are stored so the spread is visible next to each mean.

**Suite.** All runs use suite v1, frozen on 17 December 2026. Each run record stores the test fingerprint, token counts, model time, prices, check outcomes and judge scores, and links to the n8n execution.

## 6. Results

Table 4 and Figure 1 give the v1 results; all figures are means over three runs, scored on visual Bongard problems only (text twins pending, Section 3.3).

| Model | $A_{\text{bongard}}$ | $A_{\text{data}}$ | $A_{\text{tooluse}}$ | $A$ | $\bar{c}$ (USD) | $\tilde{\tau}$ (s) | pass$^3$ | $1000K$ (95% CI) |
|-------------|----|----|----|----|-----|----|----|-----------|
| deepseek-v4.1-flash | 51.8 | 92.0 | 96.7 | 80.2 | 0.0064 | 13.6 | 0.79 | 356 (253-504) |
| qwen4-35b-a3b | 58.9 | 86.3 | 91.2 | 78.8 | 0.0005 | 9.1 | 0.63 | 513 (375-709) |
| gemini-3.8-flash | 85.0 | 91.5 | 81.1 | 85.9 | 0.0198 | 22.1 | 0.90 | 525 (386-691) |
| claude-haiku-5.5 | 53.9 | 73.2 | 94.6 | 73.9 | 0.0011 | 5.1 | 0.59 | 691 (440-993) |
| gpt-6-luna | 67.9 | 57.9 | 91.3 | 72.4 | 0.0007 | 8.3 | 0.58 | 953 (652-1,233) |
| gemini-3.5-flash-lite | 54.8 | 25.4 | 0.0 | 26.7 | 0.0009 | 0.7 | 0.12 | 3,062 (2,881-3,201) |

: Benchm8 v1 results, ranked by all-in cost per 1,000 business outcomes ($h = 1$ USD for Bongard, 5 USD for data and tool use, $\lambda = 0$). Accuracies in %; $\bar{c}$ (token cost) and $\tilde{\tau}$ (model time) are per business case, as means of the category figures; intervals are clustered by test.

![Accuracy $A$ against token cost per business case (log scale), with 95% intervals clustered by test, labelled with each model's all-in cost per 1,000 outcomes. Token cost spans a factor of 44 between models, but at these prices failures, not tokens, dominate $K$.](figures/cost-accuracy.png){width=95%}

**Ranking.** DeepSeek V4.1 Flash has the lowest all-in cost, 356 USD per 1,000 business outcomes (95% interval 253-504), followed by Qwen4 35B (513) and Gemini 3.8 Flash (525). The three intervals overlap substantially, so v1 does not separate these models; it does separate them from Claude Haiku 5.5 (691), GPT-6 Luna (953) and Gemini 3.5 Flash Lite (3,062), although Haiku's interval (440-993) also overlaps the top three.

**Accuracy and the headline disagree.** Gemini 3.8 Flash is the most accurate model (85.9%, interval 81.9-89.7) and the most reliable (pass$^3$ = 0.90), yet ranks third. Its weak category is tool use (81.1%, against 91-97% for four other models), where each failed case costs 5 USD; its strength is Bongard (85.0%, against 52-68% for the rest), where a failure costs 1 USD. Within Bongard alone it beats DeepSeek at any failure cost above about 0.04 USD, by Eq. (8); within tool use DeepSeek is both cheaper and more accurate, so it dominates at every $h$. The ranking is therefore sensitive to the per-category failure costs, which are provisional (Section 4.4).

**Failures dominate cost.** Token cost per case ranges from 0.0005 USD (Qwen) to 0.020 USD (Gemini 3.8 Flash), a factor of 44, but contributes at most 20 USD to any model's $1000K$. Differences in $K$ are almost entirely differences in accuracy weighted by $h$.

**Reliability.** pass$^3$ ranges from 0.12 to 0.90. Haiku and Luna pass 0.59 and 0.58 of cases in all three runs, against mean accuracies of 73.9% and 72.4%, so a fair share of their successes do not repeat. Data cases were the most stable for the strongest models (DeepSeek and Gemini 3.8 Flash passed every data case in all three runs).

**Gemini 3.5 Flash Lite.** Flash Lite scored 0% on tool use: it returned an empty final answer in all 15 tool-use runs, after two to four model calls and usually fewer than 50 output tokens, consistent with empty or malformed tool calls through n8n's AI Agent node and OpenRouter. This looks like a provider or integration failure rather than a measure of the model's tool-use ability, and its tool-use result should not be read as such. It also scored 25.4% on data. Its headline is reported as measured, because a customer using the same route would see the same failures.

**Does Bongard track business accuracy?** Across the six models, the Spearman rank correlation between Bongard accuracy and mean business accuracy (data and tool use) is $\rho = -0.26$, and $-0.50$ with Flash Lite excluded because of its integration failure. With six models, no correlation short of about $|\rho| = 0.89$ would be significant at the 5% level, so this neither shows that Bongard measures something unrelated to business work nor that it tracks it. It does mean that v1 offers no evidence that Bongard accuracy predicts business-task accuracy, which bears on its equal weight (Section 7).

> **TODO (Oli): add text-twin accuracies and the perception gap (visual minus text) per model once the twins have run, and recompute $A_{\text{bongard}}$ as the mean of visual and text.**

## 7. Discussion and Limitations

**Choice of headline.** Reliability, context length and safety were considered as further pillars. Reliability is reported as pass$^3$ next to the headline rather than folded into it; context length and safety are not exercised enough by v1's tests to score fairly. Kapoor et al. recommend showing the cost-accuracy Pareto frontier rather than one number, because any fixed weighting embeds one buyer's preferences [@kapoor2025agents]. The all-in cost keeps a single number, which is what people quote, but makes its one value judgement explicit and in units a customer can check against their own operation: the cost of a failure, $h$. Figure 1 shows the frontier next to the headline, and the leaderboard lets readers set $h$ and $\lambda$. The ranking depends strongly on $h$ (Table 2), so readers choosing a model for a specific workflow should use their own failure cost and read the per-category results.

**Limitations.** Version 1 is small and early, and its results should be read with these limits in mind.

- *Coverage.* Twenty tests cover a slice of what people automate, and one test can move a category score. Document extraction, long-context work and multi-agent handoffs are not covered.
- *Model selection.* Only low-cost models are evaluated; frontier models come later.
- *Failure cost.* $h$ carries most of the headline's weight: in v1, token cost is at most 4% of any model's $K$. The defaults of 5 USD and 1 USD are estimates, not measurements, and the ranking of the top models depends on them (Section 6). Failures are not equal in cost: one value per category ignores that a wrong payout reconciliation costs more than a mislabelled ticket, and that unnoticed failures cost more than noticed ones. Treating $1 - A_{i,r}$ as the chance a case needs fixing is also an approximation where judged answers score partially.
- *Category weights.* Bongard counts for a third of $A$ and of $K$, although it may partly measure perception, LOGO line drawings are far from receipts and forms, and in v1 its accuracy showed no positive association with business-task accuracy across six models (Section 6). The text twins (Section 3.3) address the perception question; whether Bongard should keep equal weight is open.
- *Visual scope.* The Bongard category uses ten generated problems in one style (LOGO line drawings), and results may not transfer to photographs or documents. Abstract visual reasoning failures in vision-language models are mainly perceptual [@zhang2024visualdeductive], so the category may partly rank vision encoders rather than rule induction; the judged rule statement helps separate the two but does not isolate them.
- *Synthetic data.* Invented records are cleaner and more regular than real business data, so absolute accuracy is probably higher than in production [@wu2025tablebench].
- *In-context computation.* The data category gives the model no code tool. Customers can attach one, so the category may penalise models for a weakness that a workflow could route around.
- *Provider routing.* OpenRouter routes each call to one of several providers, which differ in speed and occasionally in quantisation, so speed partly reflects which provider served the call [@narayanan2023efficiency]. Recording or pinning the provider would reduce this.
- *Judge bias.* Judges may favour long answers [@dubois2024lengthcontrolled] or text that resembles their own; if self-preference follows familiarity rather than authorship [@wataoka2024selfpreference], vendor exclusion misses models trained on a judge vendor's outputs. Vendor exclusion, the 30% cap and reference answers reduce but do not remove these effects, and vendors on the panel receive a noisier two-judge mean. Judge agreement with human grades has not yet been measured.
- *Sampling and uncertainty.* Models that reject temperature 0 run at the provider default and may vary more between runs. Nondeterminism tracks provider load [@he2025nondeterminism], so runs made close together may understate variance. Three runs give a usable mean but only a rough estimate of reliability. Intervals clustered by test are reported, but with five tests in two categories they are approximate and probably too narrow [@bowyer2025clt].
- *Calibration.* Tests were calibrated against low-cost models of the kind being ranked, with Claude Sonnet 5.5 as the reference at 90% or above and no held-out slice. Frontier models will therefore bunch near the ceiling; a harder slice should be held back before they are added, and the suite will saturate and need harder tests.
- *Harness.* First-class n8n Agents are not tested; v1 uses the AI Agent and Basic LLM Chain nodes. Tools return canned data and do not react to the model, so v1 does not test environments with reactive or shared state [@barres2026tau2bench].

**Future work.** Planned extensions are frontier models, with a harder held-back slice; grounding $h$ in support and operations cost data from n8n customers, with per-category or per-test values and a higher cost for unnoticed failures; an interactive profile with $\lambda > 0$; a business-record variant of rule induction (for example, inferring which invoices a finance team escalates); first-class Agents once they accept images on these providers; provider pinning; and judge calibration against a human-graded sample.

## 8. Conclusion

Benchm8 measures what a new model does for the processes people run in n8n. It tests three jobs an AI step performs in a workflow, runs every test through the nodes customers use, scores business cases strictly with deterministic checks and a capped cross-vendor judge panel, and headlines the all-in cost of 1,000 business outcomes: token cost per case plus the expected cost of fixing failed cases. Because that cost depends only on a model's own measurements and published constants, a newly released model can be priced, run against the current suite version and added to the table on release day without moving any other model's score, by construction rather than by choice of anchors.

## References

## Appendix A. Data and tool-use tests

The ten Bongard tests are drawn from the private pool described in Section 3.2 and are not described individually. Expected answers are omitted for all tests.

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

## Appendix B. Rejected design: anchored efficiency multiplier

The first draft of Benchm8 scored models with an accuracy-efficiency multiplier. Cost and speed were mapped onto $[0, 1]$ on log scales between fixed anchors and clamped, with $\mathrm{clamp}(x) = \min(1, \max(0, x))$:

$$
C = \mathrm{clamp}\!\left(1 - \frac{\ln(\bar{c} / c_{\min})}{\ln(c_{\max} / c_{\min})}\right), \qquad S = \mathrm{clamp}\!\left(1 - \frac{\ln(\tilde{\tau} / \tau_{\min})}{\ln(\tau_{\max} / \tau_{\min})}\right), \tag{B1}
$$

with $c_{\min} = 10^{-4}$ USD, $c_{\max} = 1$ USD, $\tau_{\min} = 0.5$ s and $\tau_{\max} = 120$ s, and combined as

$$
E = \frac{C + S}{2}, \qquad B = 100 \cdot A \cdot (1 - w + wE), \qquad w = 0.3. \tag{B2}
$$

Fixed anchors kept a model's score independent of the other models in the table, and the multiplier gave zero to a zero-accuracy model. The design was replaced for the reasons in Section 4.4: accuracy entered linearly although failure costs do not, log-scaled cost rewarded savings worth less than one human fix, and the anchors and clamps capped slow, expensive frontier models near $B \approx 70$ whatever their accuracy. A side effect of the anchors was that a decade of speed was worth about 1.7 times a decade of cost, a weighting that no one chose. On the models of Table 2, $B$ ranked B (82% accurate, 73.3) above D (95% accurate, 68.7).
