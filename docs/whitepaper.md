# Benchm8: Measuring Language Models on Accuracy, Cost and Speed in n8n Workflows

*Oli Morris, n8n. Version 1 draft, December 2026.*

## Abstract

Public benchmarks rank language models on general capability, but they do not tell an automation team whether a new model will run its business processes better, more cheaply or faster. Benchm8 is a benchmark built to answer that question for n8n, a workflow automation platform. Version 1 contains 20 tests in three categories that mirror the jobs an AI step does inside a workflow: visual rule induction on Bongard problems generated with NVIDIA's Bongard-LOGO, execution and analysis over batches of synthetic business records, and multi-step tool use. Every test is an n8n workflow that calls the model under test through the same nodes customers use, with expected answers hidden in nodes the model never sees. Deterministic checks score each business case all-or-nothing; a cross-vendor panel of LLM judges, which never scores its own vendor's models, contributes at most 30% of a test's points. Each model runs every test three times. Benchm8 reports accuracy, cost per task and model time separately and combines them into a headline score $B = 100\,A\,(0.7 + 0.3E)$, where efficiency $E$ is the mean of log-scaled cost and speed scores between fixed anchors, so a model's score does not change when other models are added. This paper describes the design and justifies each choice; results for six low-cost models are reported in Section 6.

## 1. Introduction

When a lab releases a model, the launch post reports scores on public benchmarks such as graduate-level science, competition mathematics and coding. These scores rank models on general capability. They do not answer the question an n8n customer asks on release day: *how will model X improve the business processes I already run in n8n?*

Three properties of workflow automation make general leaderboards a poor guide. First, automations run thousands of times without supervision, so cost and latency matter as much as accuracy: a model three points more accurate but twenty times more expensive is usually the wrong choice for a step that runs on every inbound ticket. Most leaderboards report accuracy alone, or show cost and speed on a separate page, a practice Kapoor et al. criticise for agent benchmarks because it rewards needlessly costly systems [@kapoor2025agents]. Second, the harness matters. A model that performs well in a lab's own scaffold may fail when called through a workflow platform's model, agent and tool nodes. Third, business tasks have a low tolerance for partial success: a refund issued to the right customer for the wrong amount still needs a person to fix it.

Benchm8 measures what a model does inside n8n. Each test is an n8n workflow modelled on work people automate, every model is called through the same nodes, and the benchmark reports accuracy, cost and speed together with a single score that weighs them. This paper makes the following contributions:

- **A workflow-native benchmark.** Twenty tests in three categories (visual rule induction, data execution and analysis, multi-step tool use) run as n8n workflows, through the same model, AI Agent and tool nodes customers use (Section 3).
- **Strict, mostly deterministic scoring.** Business cases score all-or-nothing, deterministic checks carry at least 70% of every test's points, and a cross-vendor judge panel scores the remainder against a reference answer, with no judge scoring its own vendor (Section 4.1).
- **A headline score with fixed anchors.** Cost and speed are mapped onto log scales between fixed anchors and combined with accuracy through a bounded multiplier, so a published score does not move as models are added and a zero-accuracy model scores zero (Sections 4.2-4.4).
- **Contamination-resistant visual problems.** Bongard problems are generated from a private pool with a modified Bongard-LOGO generator and rotated across suite versions, after classic problems showed signs of memorisation (Section 3.2).
- **Versioned, fingerprinted tests.** Test workflows are frozen into a git repository with content hashes, and every run records the hash of the test it ran (Section 3.5).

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

Static benchmarks lose their power to separate models as scores approach the ceiling and as items leak into training data; MMLU [@hendrycks2021mmlu] and GSM8K [@cobbe2021gsm8k] are widely cited examples. LiveBench responds by refreshing questions from recent sources and scoring only against objective ground truth [@white2025livebench]. Benchm8's generated problems, calibration and rotation (Sections 3.2-3.4) follow the same logic.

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

### 3.3 Test construction and hidden answers

**Synthetic data.** All records, emails and contacts in the data and tool-use categories are invented for the test. Real customer data cannot be used for privacy reasons, public datasets are likely in training data, and anonymised real data carries re-identification risk and still leaks the structure of real businesses. The cost is realism, discussed in Section 7.

**Hidden answers.** Each test is a workflow that stores its expected answers in nodes the model never sees. The model receives only the task; the workflow grades the answer and emits a structured result containing every check outcome, the points scored and, where applicable, the answer passed to the judges.

**Business cases.** Each test is divided into business cases. In tool use a case is one lead, one refund or one ticket; in the data and Bongard categories each check is its own case. A case earns its points only if every check in it passes, and points add across cases (Section 4.1).

### 3.4 Calibration

A test earns its place only if it separates models. In the pilot, most low-cost models scored close to 100% on the first tool-use tests, which is saturation in miniature. Each test must now meet two conditions before a suite version is frozen: a strong reference model scores at least 90%, showing the task is solvable from what the model is given and the checks do not penalise valid answers; and low-cost models spread out rather than clustering at either end. Tests that failed the second condition were replaced with the challenge tests described in Section 3.1. Calibrating against today's models ties the suite's difficulty to them, so tests will saturate again and need replacing.

### 3.5 Versioning

Tests are built and debugged as workflows in n8n, which also makes them easy to change. A freeze command snapshots every test workflow into a git repository and records a fingerprint for each: a SHA-256 hash of the workflow's nodes and connections, ignoring canvas positions. The set of frozen tests is a suite version. Every run records the fingerprint of the test it ran, and the runner refuses to run a test whose live fingerprint differs from the frozen one. Scores are compared only within a suite version, because a small change to one test's wording or checks can move scores by a few points; when the suite changes, models are rerun. Freezing from n8n to git keeps authoring in n8n while giving git's history and review, and content hashes catch silent edits that a manually bumped version label would miss.

## 4. Scoring

### 4.1 Accuracy

Wherever an answer has a right value (a total, a set of flagged rows, a tool called with the right email address) a deterministic check scores it. Deterministic checks are free, instant, reproducible and auditable. A wrong or unparseable answer scores zero on that check; a provider error scores zero on every check and is recorded as an error.

Let a test have business cases $i = 1, \dots, n$, where case $i$ is worth $P_i$ points and has a set of checks $X_i$. The check points scored in run $r$ are

$$
p_r = \sum_{i=1}^{n} P_i \cdot \mathbf{1}\!\left[\,\text{every } x \in X_i \text{ passes in run } r\,\right], \qquad P = \sum_{i=1}^{n} P_i. \tag{1}
$$

**Strict cases, additive tests.** Partial credit per check was used in the pilot and abandoned for two reasons. A business process done almost right is still wrong and needs a person to fix it, so scoring it at 80% overstates the model. Per-check credit also compressed scores: mid-range models landed between 90% and 100% on tool use because most checks were easy and the one discriminating check carried few points. AutomationBench applies the strict rule per task [@shepard2026automationbench]. With five tests per category, whole-task pass/fail would put category scores in steps of 20 points and let one flaky check swing a result, so Benchm8 applies it per case. A model that handles three of four refunds still outscores one that handles none, and per-check results are stored so a whole-task pass rate can be computed from the same data.

**Judge panel.** Some answers have no single right form, such as a stated Bongard rule or a written summary. These are scored by three judge models, one each from Anthropic, OpenAI and Google. Each judge receives a rubric, a reference answer written with the test and the answer under test, and scores each criterion from 0 to 3. Let $J$ be the judge points available in a test (zero if it has no judged answer) and $K_r$ the eligible judges, namely the panel minus any judge from the subject model's vendor. If judge $k$ awards $s_k$ of a possible $m_k$, the judge fraction and run accuracy are

$$
\bar{q}_r = \frac{1}{|K_r|} \sum_{k \in K_r} \frac{s_k}{m_k}, \tag{2}
$$

$$
a_r = \frac{p_r + \bar{q}_r \, J}{P + J}, \qquad J \le 0.3\,(P + J). \tag{3}
$$

Each design element addresses a known judge weakness (Section 2.4). A panel from three vendors dilutes any single vendor's house style, following evidence that cross-family panels agree more closely with humans than a single judge [@verga2024juries]. Excluding a judge from its own vendor removes self-preference, the bias most likely to distort a leaderboard of vendors; Anthropic, OpenAI and Google models therefore receive a two-judge mean, which is slightly noisier. A reference answer anchors the judge to the test author's intent [@thakur2025judging]. The coarse four-point scale (missing, partial, mostly there, complete) is a design judgement: each level has a plain meaning, which should make marks more consistent than on a ten- or hundred-point scale, although this has not been tested for Benchm8's rubrics. The 30% cap in Eq. (3) bounds the influence of the least reproducible part of the pipeline: at least 70% of every test's points come from checks that give the same result on every rerun. A 50% cap would allow richer open-ended tasks and was rejected for that reason. In a Bongard test, the four query labels are worth 1 point each and the stated rule 1.5 points, a judge share of $1.5/5.5 \approx 27\%$. The rule is judged because labels alone are weak evidence: random guessing expects 2 of 4 label points, and correct labels with a wrong rule usually indicate luck or a shortcut.

**Aggregation.** Category accuracy $A_g$ is the mean of $a_r$ over all runs $R_g$ in category $g$, and overall accuracy $A$ is the mean of the three category accuracies:

$$
A_g = \frac{1}{|R_g|} \sum_{r \in R_g} a_r, \qquad A = \frac{1}{3} \sum_{g \in \{\text{bongard},\, \text{data},\, \text{tooluse}\}} A_g. \tag{4}
$$

Every test has three runs, so tests within a category carry equal weight. Weighting categories equally prevents Bongard, with ten tests, from setting half of $A$, and ties each category's weight to a decision about what matters rather than to how many tests it holds. The cost is that one Bongard test counts half as much as one data or tool-use test; Bongard has more tests because each carries only five points, and ten give a steadier estimate.

### 4.2 Cost

For a run with $t_{\text{in}}$ input and $t_{\text{out}}$ output tokens, summed over every call to the model under test, at per-token prices $\pi_{\text{in}}$ and $\pi_{\text{out}}$, the cost is

$$
c_r = t_{\text{in}}\,\pi_{\text{in}} + t_{\text{out}}\,\pi_{\text{out}}. \tag{5}
$$

Reasoning tokens count as output because providers bill them that way. Cost per task is weighted by category, like accuracy:

$$
\bar{c}_g = \frac{1}{|R_g|} \sum_{r \in R_g} c_r, \qquad \bar{c} = \frac{1}{3} \sum_{g} \bar{c}_g. \tag{6}
$$

The mean is used because cost adds up: an expensive outlier run is a real cost to a team running a workflow a thousand times. Prices are stored separately from token counts, so a model can be re-priced at a negotiated rate without being rerun.

### 4.3 Speed

For a run, $\tau_r$ is the sum of execution times of every call to the model under test, measured on the model node; time spent in tools is excluded. The speed figure is the mean over categories of the per-category median:

$$
\tilde{\tau}_g = \operatorname{median}_{r \in R_g} \tau_r, \qquad \tilde{\tau} = \frac{1}{3} \sum_{g} \tilde{\tau}_g. \tag{7}
$$

Model time alone is measured because simulated tools return instantly and real ones vary by service. Measured time includes the serving provider's hardware and load as well as the model [@narayanan2023efficiency]; Section 7 discusses this. The median damps a single slow response from a congested provider, as in Artificial Analysis's performance methodology [@aaPerformanceMethodology]. It is taken within a category, where runs are alike, so that Bongard's image-heavy runs do not dominate. End-to-end model time is used rather than time to first token or tokens per second, because a workflow waits for the whole answer before its next node runs.

### 4.4 Headline score

Let $\mathrm{clamp}(x) = \min(1, \max(0, x))$. The cost score $C$ and speed score $S$ map cost and time onto $[0, 1]$ on a log scale between fixed anchors:

$$
C = \mathrm{clamp}\!\left(1 - \frac{\ln(\bar{c} / c_{\min})}{\ln(c_{\max} / c_{\min})}\right), \qquad c_{\min} = 10^{-4} \text{ USD}, \quad c_{\max} = 1 \text{ USD}, \tag{8}
$$

$$
S = \mathrm{clamp}\!\left(1 - \frac{\ln(\tilde{\tau} / \tau_{\min})}{\ln(\tau_{\max} / \tau_{\min})}\right), \qquad \tau_{\min} = 0.5 \text{ s}, \quad \tau_{\max} = 120 \text{ s}. \tag{9}
$$

Efficiency $E$ is their mean, and the Benchm8 score $B$ scales accuracy by an efficiency multiplier with weight $w$:

$$
E = \frac{C + S}{2}, \qquad B = 100 \cdot A \cdot \bigl(1 - w + wE\bigr), \qquad w = 0.3. \tag{10}
$$

**Fixed anchors.** Min-max scaling against the cheapest and most expensive model in the table, or relative ratings as in LMArena [@chiang2024chatbotarena], make each model's score depend on which other models are present. With fixed anchors, $C$ and $S$ depend only on the model's own cost and time, so a score published today means the same after more models are added. The cost floor of $10^{-4}$ USD per task is about a thousand tokens at 0.10 USD per million, near the cheapest current prices; the ceiling of 1 USD per task is 1,000 USD per thousand runs, beyond what most teams would pay for one automated step. The time floor of 0.5 s is near the limit set by a network round trip and a short answer; 120 s is beyond the point where a workflow behind a webhook or chat would time out. Models beyond the anchors are clamped. If prices fall far enough that most models sit at the floor, the anchors will be revised in a new suite version.

**Log scales.** Model prices span about four orders of magnitude. On a linear scale, every model below a few cents per task would cluster at the top. On a log scale each tenfold change moves the score equally, which matches how teams compare prices: in multiples rather than cents. The anchors also fix an exchange rate. A tenfold price cut raises $C$ by $1/4$, $E$ by $1/8$ and the multiplier by $w/8 \approx 0.04$; for a model at 80% accuracy this is worth about 3 points of $B$, the same as about 4 points of accuracy. The speed range spans $\log_{10} 240 \approx 2.4$ decades, so a decade of speed is worth about 1.7 times a decade of cost. This weighting follows from the anchors rather than from a deliberate choice; it is defensible because latency limits are usually harder than budgets.

**Multiplier rather than weighted sum.** A weighted sum such as $0.7A + 0.3E$ gives a free, instant model 30 points for answering every question wrong. The multiplier makes accuracy a precondition ($B = 0$ when $A = 0$) and lets efficiency scale the score between 70% and 100% of accuracy. Cost per correct answer, $\bar{c}/A$, was also considered; it has no place for speed and is unbounded as accuracy approaches zero.

**Choice of $w$.** The weight sets how much accuracy a cheap, fast model can give up and still tie an accurate, slow, expensive one. A model with $E = 1$ scores $100A'$, so it ties a model with accuracy $A$ and efficiency $E$ when

$$
A' = A\,(1 - w + wE). \tag{11}
$$

For $A = 0.95$ and $E = 0.1$, the tying accuracy $A'$ is 77.9% at $w = 0.2$, 69.4% at $w = 0.3$, 60.8% at $w = 0.4$ and 52.3% at $w = 0.5$. At $w = 0.3$ a cheap, fast model needs about 70% accuracy to tie. A model that gets three tasks in ten wrong already needs a person checking its work; at $w = 0.5$ a model that fails nearly half its tasks would tie a 95% model, and at $w = 0.2$ the score is close to an accuracy-only ranking. A higher weight suits high-volume, low-stakes steps such as message tagging. Because $w$ is published and all inputs are stored, $B$ can be recomputed with any weight.

**Worked example.** Table 2 applies Eqs. (8)-(10) to four hypothetical models. B and C finish within half a point: C is nine points more accurate, and B makes up the gap by being 15 times cheaper and four to five times faster. D is the most accurate and scores below both because its efficiency is close to zero. At $w = 0.5$ the order changes, which is why the three pillars are always published next to the headline.

| Model | $A$ | Cost/task (USD) | Model time (s) | $C$ | $S$ | $E$ | $B$ | $B$ ($w=0.5$) |
|---|---|----|----|---|---|---|---|----|
| A | 0.70 | 0.0003 | 1.2 | 0.88 | 0.84 | 0.86 | 67.1 | 65.1 |
| B | 0.82 | 0.002 | 4 | 0.67 | 0.62 | 0.65 | 73.3 | 67.6 |
| C | 0.91 | 0.03 | 18 | 0.38 | 0.35 | 0.36 | 73.6 | 62.0 |
| D | 0.95 | 0.40 | 90 | 0.10 | 0.05 | 0.08 | 68.7 | 51.1 |

: Worked example of the headline score for four hypothetical models ($w = 0.3$ unless stated).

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

**Sampling and runs.** Each model runs each test three times, for 360 subject runs in total (6 models $\times$ 20 tests $\times$ 3 runs) plus judge calls. Hosted models vary between runs even at temperature 0: Atil et al. observed accuracy swings of up to 15% across repeated runs [@atil2025nondeterminism], and agentic trajectories diverge within the first few percent of tokens [@bjarnason2026randomness]. Temperature 0 is still requested where the model accepts it, to reduce variance; models that reject a temperature setting, as many reasoning models do, run at the provider default. The temperature is recorded with every run. Three runs is a compromise between rigour and the cost of scoring a model on release day; AutomationBench 1.5 uses five [@zapier2026automationbench15]. Per-run results are stored so the spread is visible next to each mean.

**Suite.** All runs use suite v1, frozen on 17 December 2026. Each run record stores the test fingerprint, token counts, model time, prices, check outcomes and judge scores, and links to the n8n execution.

## 6. Results

> **TODO (Oli): results land around 16:00 on 17 December 2026. Fill Table 4 from results/v1/leaderboard.json and write this section. No numbers below are real.**

| Model | $A_{\text{bongard}}$ | $A_{\text{data}}$ | $A_{\text{tooluse}}$ | $A$ | $\bar{c}$ (USD) | $\tilde{\tau}$ (s) | $C$ | $S$ | $E$ | $B$ |
|--------------|-----|-----|-----|---|----|---|---|---|---|---|
| claude-haiku-5.5 | . | . | . | . | . | . | . | . | . | . |
| gpt-6-luna | . | . | . | . | . | . | . | . | . | . |
| gemini-3.8-flash | . | . | . | . | . | . | . | . | . | . |
| gemini-3.5-flash-lite | . | . | . | . | . | . | . | . | . | . |
| deepseek-v4.1-flash | . | . | . | . | . | . | . | . | . | . |
| qwen4-35b-a3b | . | . | . | . | . | . | . | . | . | . |

: TODO. Benchm8 v1 results: category and overall accuracy, cost per task, model time, cost, speed and efficiency scores, and headline score ($w = 0.3$), each a mean over three runs.

TODO (Oli): suggested content for the prose. (i) Ranking by $B$ and by $A$, and where they differ. (ii) Per-category spread, especially whether Bongard separates models. (iii) Run-to-run spread per model, and intervals clustered by test (Section 7). (iv) Notable failure modes, such as the failed calendar hold in the rescheduling test.

## 7. Discussion and Limitations

**Choice of pillars.** Reliability, context length and safety were considered as further pillars. Run-to-run variance is reported alongside the score rather than folded into it; context length and safety are not exercised enough by v1's tests to score fairly. A cost-accuracy Pareto frontier, as Kapoor et al. recommend [@kapoor2025agents], is a better tool for exploring trade-offs than any single number, and any fixed $w$ embeds one buyer's preferences. A single number is still what people quote, so Benchm8 publishes the pillars next to the headline and treats $w = 0.3$ as a default for business processes rather than a universal answer. The headline is sensitive to $w$ (Table 2), and readers choosing a model for a specific workflow should read the per-category accuracy, cost and speed rather than the headline alone.

**Limitations.** Version 1 is small and early, and its results should be read with these limits in mind.

- *Coverage.* Twenty tests cover a slice of what people automate, and one test can move a category score. Document extraction, long-context work and multi-agent handoffs are not covered.
- *Model selection.* Only low-cost models are evaluated; frontier models come later.
- *Visual scope.* The Bongard category uses ten generated problems in one style (LOGO line drawings), and results may not transfer to photographs or documents. Abstract visual reasoning failures in vision-language models are mainly perceptual [@zhang2024visualdeductive], so the category may partly rank vision encoders rather than rule induction; the judged rule statement helps separate the two but does not isolate them.
- *Synthetic data.* Invented records are cleaner and more regular than real business data, so absolute accuracy is probably higher than in production [@wu2025tablebench].
- *In-context computation.* The data category gives the model no code tool. Customers can attach one, so the category may penalise models for a weakness that a workflow could route around.
- *Provider routing.* OpenRouter routes each call to one of several providers, which differ in speed and occasionally in quantisation, so speed partly reflects which provider served the call [@narayanan2023efficiency]. Recording or pinning the provider would reduce this.
- *Judge bias.* Judges may favour long answers [@dubois2024lengthcontrolled] or text that resembles their own; if self-preference follows familiarity rather than authorship [@wataoka2024selfpreference], vendor exclusion misses models trained on a judge vendor's outputs. Vendor exclusion, the 30% cap and reference answers reduce but do not remove these effects, and vendors on the panel receive a noisier two-judge mean. Judge agreement with human grades has not yet been measured.
- *Sampling and uncertainty.* Models that reject temperature 0 run at the provider default and may vary more between runs. Nondeterminism tracks provider load [@he2025nondeterminism], so runs made close together may understate variance. Three runs give a usable mean but only a rough estimate of reliability; pass$^k$-style figures need more runs. With 20 tests, differences of a few points between models may be within noise, and intervals should be computed with methods suited to small samples and clustered by test rather than as normal-approximation error bars over all runs [@bowyer2025clt].
- *Calibration.* Tests were calibrated against low-cost models of the kind being ranked, with no held-out slice, so difficulty is tuned to today's models; the suite will saturate and need harder tests.
- *Harness.* First-class n8n Agents are not tested; v1 uses the AI Agent and Basic LLM Chain nodes. Tools return canned data and do not react to the model, so v1 does not test environments with reactive or shared state [@barres2026tau2bench].

**Future work.** Planned extensions are frontier models; a text variant of rule induction over business records (for example, inferring which invoices a finance team escalates), which isolates induction from perception; first-class Agents once they accept images on these providers; provider pinning; judge calibration against a human-graded sample; and confidence intervals next to every published score.

## 8. Conclusion

Benchm8 measures what a new model does for the processes people run in n8n. It tests three jobs an AI step performs in a workflow, runs every test through the nodes customers use, scores business cases strictly with deterministic checks and a capped cross-vendor judge panel, and combines accuracy, cost and speed into a score anchored so that it does not drift as models are added. Because the anchors are fixed, a newly released model can be priced, run against the current suite version and added to the table on release day without moving any other model's score.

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
