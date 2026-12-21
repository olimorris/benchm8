# Benchm8: A Benchmark for Evaluating Language Models in n8n AI Agents and Workflows

*Oli Morris, n8n. Version 1 draft, December 2026.*

## Abstract

Benchm8 is a benchmarking tool built in n8n that answers the question teams ask whenever a new language model is released: *how will model X improve the business processes I already run?* Each test is an n8n workflow run through the same nodes customers use, covering data analysis, multi-step tool use, and visual puzzles called Bongard problems. In a Bongard problem, twelve simple line drawings are split into two groups of six by an unwritten rule, and the model must figure out the rule and sort four new drawings. Benchm8 generates every puzzle fresh using NVIDIA's Bongard-LOGO generator, which draws each panel from a short drawing script, and withholds the key from the model. Each puzzle also has a text twin: the same scene written as a slightly altered drawing script designed to discourage literal matching. Comparing a model's accuracy on the drawings against its accuracy on the text gives its representation gap. Every test is split into business cases, such as a single refund request or one puzzle, scored strictly and combined with token cost into one fixed 0-1000 headline number, the Benchm8 score. In this eleven-model pilot, the Bongard puzzles separate models sharply: five of the six low-cost models score 52-68% on the drawings, and only GPT-6.3 Astra labels every puzzle right across all three runs. Most models score about as well on drawings as on text; only Qwen4 35B has a clear representation gap, though DeepSeek V4.1 Flash scores 67.8% on text against 51.8% on drawings. Bongard accuracy does not clearly predict accuracy on data and tool-use tasks. Claude Opus 5.5 has the highest Benchm8 score (930), ahead of GPT-6.2 Sol (924), GPT-6.3 Astra (914) and the best low-cost model, DeepSeek V4.1 Flash (910), though all four 95% confidence intervals overlap. The leading frontier models cost more per token, but they fail fewer business cases.

## 1. Introduction

When a lab releases a new language model, the launch post reports scores on public benchmarks such as graduate-level science, competition maths and coding. Those scores rank general capability, but they do not answer the question an n8n customer asks on release day: *how will model X improve the AI agents and workflows I already run in n8n?*

Three realities of production workflows make general leaderboards a poor guide:

- **Volume multiplies both cost and mistakes.** A workflow step can run thousands of times unattended. Token spend and failure rates both scale with volume, so accuracy must be weighed against cost. Most leaderboards report accuracy alone or put cost on a separate page, a practice Kapoor et al. criticise for agent benchmarks because it rewards needlessly expensive systems [@kapoor2025agents].
- **The platform around the model matters.** A model that performs well in a lab's own test setup can fail when called through a workflow platform's model, agent and tool nodes.
- **Business work rarely tolerates partial success.** A refund issued to the right customer for the wrong amount still needs a person to fix it.

Benchm8 tests models directly inside n8n. Each test is an n8n workflow modelled on work people hand to AI steps, covering three categories: data analysis, multi-step tool use, and visual puzzles called Bongard problems. Every model is called through the same n8n nodes, and every test is split into *business cases*, the individual units of work a person would check or fix one at a time, such as one refund request, one support ticket or one visual puzzle.

Benchm8 combines accuracy and token cost into a single headline number, the Benchm8 score, on a fixed 0-1000 scale where 0 and 1000 have fixed meanings so adding a new model never shifts existing scores. Model response time (speed) is recorded as an unscored column alongside the results.

This paper makes six contributions:

- **Real workflow tests running inside n8n.** Data-analysis, multi-step tool-use and visual puzzle tests all run as n8n workflows through the same model, AI Agent and tool nodes customers use (Section 3).
- **Freshly generated Bongard puzzles.** Visual puzzles are generated from short drawing scripts in the LOGO language (step-by-step commands that trace lines and curves on a canvas) using NVIDIA's Bongard-LOGO generator, then stored in a private pool. Prior exposure to similar puzzles cannot be ruled out. The pilot repository includes generation seeds, so the original puzzles can be reconstructed. Classic Bongard puzzles were dropped after showing signs of memorisation (Section 3.3).
- **Text twins and a representation gap.** Each Bongard puzzle is paired with a text twin: the same scene given as its LOGO drawing script, with names stripped and coordinates slightly rotated, scaled and nudged to discourage literal matching. The difference between visual and text accuracy measures how performance changes with the input format (Sections 3.3 and 6).
- **Strict, mostly code-checked grading.** Data and tool-use business cases score all-or-nothing. For Bongard puzzles, a model labels four new drawings as left or right; because random guessing gets two right on average, a model only earns label credit for getting three (half credit) or all four right (full credit). In the pilot, code checks carry at least 70% of every case's credit, and a panel of three frontier judge models from different labs scores open-ended answers against a reference answer, with no judge scoring models from its own vendor (Sections 4.1-4.3).
- **One fixed-scale score per business outcome.** The Benchm8 score (0-1000) combines token cost per business case with failed cases counted at reader-adjustable failure weights, accompanied by three-run reliability and 95% confidence intervals (Sections 4.5-4.6).
- **Versioned, fingerprinted tests.** Each run records a SHA-256 fingerprint of the workflow’s node configuration and connections (Section 3.5).

## 2. Related Work

Benchm8 sits alongside two families of evaluations: benchmarks of business and agent tasks, and general model leaderboards.

The closest business benchmark is Zapier's AutomationBench, which asks agents to complete multi-app workflows in a simulated company with 47 SaaS tools [@shepard2026automationbench; @zapierAutomationBenchRepo]. Scoring is deterministic on the final app state, with no LLM judge, and every check must pass; version 1.5 runs each task five times and counts only tasks solved on all five [@zapier2026automationbench15]. Artificial Analysis runs an independent version, AutomationBench-AA, on Zapier's held-out set with partial credit and zero for guardrail violations [@aaAutomationBenchAA]. Elsewhere, $\tau$-bench evaluates customer-service agents against a simulated user, checks the final database state, and introduces pass$^k$, the probability that all $k$ trials succeed [@yao2024taubench]. The Berkeley Function Calling Leaderboard (BFCL) checks tool calls against an answer key by syntax matching [@patil2025bfcl], though an Epoch AI review found defects in 24 of 50 sampled tasks [@epoch2026bfclreview]. Broader environment benchmarks such as AppWorld [@trivedi2024appworld], WorkArena [@drouin2024workarena], TheAgentCompany [@xu2025theagentcompany] and GAIA [@mialon2024gaia] similarly favour exact state or answer checks. For data work, DA-Code [@huang2024dacode] and InfiAgent-DABench [@hu2024infiagentdabench] give models a code sandbox, and TableBench shows a wide gap between academic table benchmarks and industrial data reasoning [@wu2025tablebench].

General leaderboards take different approaches to ranking. The Artificial Analysis Intelligence Index averages single-run pass rates (pass@1) across nine evaluations, including AutomationBench-AA at 5% weight, and reports cost and speed separately [@aaIntelligenceMethodology; @aaPerformanceMethodology]. LMArena (formerly Chatbot Arena) ranks models from blind pairwise human votes [@chiang2024chatbotarena]; its scores are relative and shift as models are added. HELM measures accuracy, calibration, robustness and efficiency across many scenarios without combining them into one score [@liang2023helm], and its efficiency study shows that timing measured through external APIs mixes model speed with the provider's serving stack and load [@narayanan2023efficiency]. Kapoor et al. argue that agent evaluations should weigh cost and accuracy jointly [@kapoor2025agents]. Evaluation toolkits such as EleutherAI's lm-evaluation-harness [@biderman2024lessons; @eleutherHarnessRepo], the UK AI Security Institute's Inspect [@aisiInspect] and promptfoo [@promptfooAssertions] provide machinery for building tests, but are frameworks, not business benchmarks.

These benchmarks share Benchm8's preference for exact, code-based checks, yet none runs inside n8n's nodes and none folds token cost into its headline score. Table 1 summarises the gap each leaves for an n8n customer.

| Benchmark | Scoring | Gap for an n8n customer |
|-------------|-----------|-----------|
| AutomationBench [@shepard2026automationbench] | Final-state checks; all checks must pass | Zapier setup; no cost in score |
| AutomationBench-AA [@aaAutomationBenchAA] | Partial credit; zero on guardrail violation | Same platform gap; efficiency reported separately |
| AA Intelligence Index [@aaIntelligenceMethodology] | Weighted single-run pass rate | Mostly not business tasks; cost-accuracy trade-off left to reader |
| BFCL v4 [@patil2025bfcl] | Syntax matching of function calls | Tests the call format, not the business outcome |
| $\tau$-bench [@yao2024taubench] | Final database state; pass$^k$ reliability | Customer-service dialogue; no cost or speed |
| LMArena [@chiang2024chatbotarena] | Human preference votes | Preference, not correctness; scores shift as models are added |
| HELM [@liang2023helm] | Per-metric, per-scenario | Academic tasks; no single trade-off |

: Benchmarks related to Benchm8 and the question each leaves open for an n8n customer. Evaluation toolkits (lm-evaluation-harness, Inspect, promptfoo) are omitted because they do not publish model comparisons.

## 3. The Benchm8 Tasks

Version 1 contains three categories and 20 tests: five data-analysis tests, five tool-use tests and ten Bongard puzzles. Each Bongard puzzle also has a text twin (Section 3.3), so a model runs 30 tests in all. The categories reflect three common jobs an AI step performs in an n8n workflow: analyse a batch of records, act through tools, and infer a rule from visual examples. Appendix A lists all ten data and tool-use tests.

### 3.1 Data analysis

In each data test, the model receives roughly 80 to 200 synthetic records shaped like data in real n8n templates (orders, support tickets, CRM leads, ad campaigns or inventory events). It must compute figures, flag rows that match a condition and summarise its findings in a single model call with no code interpreter.

This mirrors how many teams use an LLM node instead of writing a Code node. It tests whether a model can compute accurately over a batch without dropping or inventing rows, which is a different skill from writing Python in a sandbox [@huang2024dacode; @hu2024infiagentdabench]. Batches are large enough to rule out quick visual scanning, yet small enough to fit inside any current model's context window. Three of the five tests are multi-step challenges where an early slip carries through to the end: reconciling 84 multi-currency orders against 109 processor transactions to spot missing or mismatched payouts; calculating support response times in business minutes across three time zones with holidays to catch service-level agreement (SLA) breaches; and replaying 170 inventory events with voids and transfers to find the true stock position.

### 3.2 Tool use

In each tool-use test, the model receives a business task and a set of simulated tools, such as reading email, looking up contacts, creating tasks or scheduling meetings. It must call the right tools, in a workable order, with the right arguments.

Tool-calling agents fail in ways single-call prompts miss: picking the wrong tool, passing a wrong argument, or abandoning a multi-step job halfway. Every simulated tool returns fixed, pre-written data so every run starts from the exact same state and can be checked reliably without depending on live external APIs. Checks also test restraint: the model must not issue a refund for an ineligible request or cancel an unrelated appointment. In the hardest test, rescheduling an installation appointment, one calendar hold fails partway through and the model must notice the error and re-plan instead of reporting success.

### 3.3 Bongard problems

#### What a Bongard problem is

Bongard problems come from Mikhail Bongard's 1967 book on pattern recognition [@bongard1970; @wikipediaBongard]. Each puzzle shows twelve small drawings, called *panels*, split into two groups of six. Every panel on the left follows an unwritten rule that every panel on the right breaks, and the solver must figure out the rule from those examples alone (Figure 1). Douglas Hofstadter described the skill of solving them as close to "the core of 'pure' intelligence" [@hofstadter1979; quoted in @wikipediaBongard]. Inferring an unwritten rule from a handful of positive and negative examples is also a routine business task, such as deciding which invoices to escalate or which leads to route to sales based on past examples.

![An example Bongard problem from the Benchm8 pool (not part of the v1 test set). Every panel on the left shows two complete circles, moved and resized. Every panel on the right shows one circle and one figure that starts like a circle but has one curved stroke changed, so it no longer closes. Position and size never matter. In a Benchm8 test the model sees a sheet like this, labels four new panels as left or right, and states the rule in words.](figures/bongard-example.png){width=75%}

#### Why Bongard problems are hard and why Benchm8 uses them

Multimodal language models (models that accept images as well as text) still struggle with Bongard puzzles. Małkiński, Pawlonka and Mańdziuk tested eight multimodal models on three Bongard datasets and found that redrawing synthetic concepts as realistic photographs (Bongard-RWR) did not close the gap, pointing to limits in abstract visual reasoning [@malkinski2025reasoning]. Scaling that test to 5,400 human-checked puzzles (Bongard-RWR+) showed that vision-language models spot broad concepts but miss fine-grained ones [@pawlonka2026rwrplus]. On Bongard's original 100 puzzles, the strongest model in Bongard in Wonderland, o1, solved 43 and missed concepts people find obvious, such as spirals [@wust2024wonderland]. Similar weaknesses appear on Raven's Progressive Matrices, where vision-language models lag far behind their text reasoning because they fail to perceive and separate the patterns in the panels [@zhang2024visualdeductive]. Specialist solvers take a different route, representing each concept as a short visual program and inferring it statistically [@depeweg2024solving], while other benchmarks test natural photographs of human-object interactions (Bongard-HOI) [@jiang2022bongardhoi] or open-world scenes (Bongard-OpenWorld, where the best approach reached about 64% against 50% for guessing) [@wu2024bongardopenworld].

Because few-shot visual abstraction is a known weak spot, Bongard puzzles separate models cleanly. Many n8n workflows also start with images, such as receipts, scanned forms, product photos and support screenshots, and every model in v1 accepts images. ARC-AGI-2 tests a similar skill and keeps private evaluation sets to prevent training-data leaks [@chollet2025arcagi2]; Benchm8 uses Bongard puzzles because business inputs arrive as images rather than text grids, and because a generator provides an unlimited supply of fresh puzzles with known answers. Images also use more tokens than text, which shows up in token cost just as it would for a customer.

#### How each puzzle is tested and generated

In each Benchm8 Bongard test, the model sees the twelve-panel sheet plus four new query panels. It must label each query *left* or *right* and state the rule in words. Plain code checks the labels; the judge panel scores the stated rule (Section 4.2), because getting the labels right while stating a wrong rule usually means luck or a shortcut.

All puzzles are generated with NVIDIA's Bongard-LOGO generator, released under the MIT licence [@nie2020bongardlogo; @nvlabsBongardLogoRepo]. The generator draws each panel from a short script in the LOGO drawing language (commands that move a pen forward, turn, and trace arcs), so the underlying rule is known exactly. Benchm8 generates every puzzle from fresh random seeds; none comes from the public Bongard-LOGO dataset, which may appear in training data. Bongard-LOGO covers three problem types: free-form shapes, basic shapes and abstract properties such as convexity or symmetry.

We made two changes to the generator. First, stroke textures no longer differ between the left and right sides, removing a known shortcut where texture alone gave away the answer. Second, candidate puzzles with borderline panels, where a careful person could reasonably disagree on the label, are discarded. The pilot used ten fixed pairs from a pool of 100 puzzles. Each set of four queries contained exactly two examples from each side. A solver that recognised this pattern could infer the fourth label from three correct ones. Rotating private puzzles reduces reuse but cannot guarantee that similar examples were absent from training. Classic Bongard problems were tried during development and dropped: all six low-cost v1 models solved the ones we tested, and Claude Sonnet 5.5 even named one by its number in Bongard's book. That sharp jump over published scores [@wust2024wonderland] points to memorisation of the widely published originals.

The follow-up generator draws 30 pairs, ten per type, using a private key. It chooses uniformly among the 14 four-label sequences containing both sides. The fourth label can still be inferred when the first three agree. A private manifest records file digests so reviewers can verify the inputs and keys. The final set still needs screening for repeated visual templates and plausible alternative rules.

#### Text twins and the representation gap

Each visual problem has a *text twin* with the same intended rule, example labels and query order. Instead of images, the model reads transformed LOGO drawing scripts. We call the difference in blended accuracy (visual minus text) the *representation gap*. Reading code also takes skill. A gap can reflect how a model reads either format, the transformations or how judges score its explanation. It cannot isolate perception from reasoning.

Raw drawing scripts could leak the answer, so the generator applies four safeguards to every text twin. It strips shape names and identifiers, leaving only drawing steps and numbers. It randomises panel order so position carries no clue. It starts each closed shape at a random joint and traces it in a random direction so identical shapes do not match line for line. Finally, it applies small random variations from the puzzle's seed: rotating each drawing (0-360 degrees), scaling it (0.75-1.3x), nudging joints by up to 3% of the stroke size and shifting curve angles by up to 4 degrees. The generator checks the altered geometry and retries when scripts are easy to distinguish by a single edit. These checks cannot rule out all shortcuts. The images and answers remain unchanged. Each text twin is scored like the visual puzzle and counts as its own business case. Category accuracy for Bongard is the mean of visual and text accuracy, and Section 6 (Table 5) reports each model's representation gap.

### 3.4 How tests are built

All records, emails and contacts in the data and tool-use tests are synthetic. Real customer data cannot be used for privacy reasons, public datasets are often in training data, and anonymised records still risk re-identification while exposing real business structures. Synthetic data is cleaner than production data, a trade-off discussed in Section 7.

Each test workflow stores its expected answers in nodes the subject model never sees. The model receives only the task prompt and tools; the workflow grades the output automatically and records every check outcome along with any open-ended answer sent to the judges.

Every test is divided into *business cases*, the units of work a person would review or fix one at a time. In tool use, a business case is one lead, one refund or one ticket. In data analysis, a business case is one deliverable, such as a reconciliation's list of unmatched payments. Each Bongard puzzle (visual or text) is one business case.

### 3.5 Calibration and versioning

Early tool-use tests often gave low-cost models full marks. We replaced several with harder challenges (Sections 3.1 and 3.2). Earlier drafts described a selection rule: Claude Sonnet 5.5 had to score at least 90% and lower-cost models had to show a spread of scores. Neither the early tool-use log nor the v1 run log includes a Sonnet subject. We cannot verify whether separate calibration runs took place or whether every test met that rule. A high score from one model would not establish fairness.

The pilot had no independent held-out set. Claude Opus 5.5 coordinated development, and a Claude Fable 5.2 subagent designed the harder challenges. Project credits do not identify who wrote every prompt, generator, reference or rubric. Familiarity with a model family's conventions could affect results in either direction. For the next evaluation we propose two independent solutions, a review of ambiguity without model identities or answer keys, and a written record of exclusions before collecting model responses.

The freeze command snapshots workflows from a saved roster. The fingerprint covers node configuration and connections but excludes canvas positions, node IDs and the contents of external files. The pilot manifest records changes to model routing and accepts earlier fingerprints where prompts, data and grading were retained. Section 5 describes the runs excluded after a routing change.

## 4. Evaluation

Benchm8 scores every answer at the level of the *business case*. Accuracy, token cost and the Benchm8 score are all calculated per business case. In the equations below, $r = 1, 2, 3$ indexes the three runs of a test, $t$ indexes a test, $i$ indexes a business case inside that test, and $g$ indexes one of the three categories.

### 4.1 Business cases and checks

Whenever an answer has an exact right value, such as a total, a list of flagged rows, or a tool called with the right email address, plain code checks it. Code checks are free, instant, repeatable and easy to audit. A wrong or unreadable answer fails that check; a provider error fails every check in the run and is logged as an error.

#### All-or-nothing business cases

Each test $t$ contains $n_t$ business cases of equal weight, and each case $i$ has its own set of code checks $X_i$. A data or tool-use case earns full credit (1) only if every check in that case passes, and 0 otherwise:

$$
u_{i,r} = \begin{cases} 1 & \text{if every check in } X_i \text{ passes in run } r, \\ 0 & \text{otherwise.} \end{cases} \tag{1}
$$

A case is either done right or needs a human to fix it; getting most of a refund right earns nothing. We tried partial credit per check in the pilot and dropped it for two reasons: it overstated usefulness on broken outputs, and it compressed mid-range tool-use scores between 90% and 100% because easy checks outnumbered the hard ones. AutomationBench applies this strict rule to an entire workflow [@shepard2026automationbench]. With only five tests each in data and tool use, whole-workflow pass/fail would move category scores in 20-point jumps, so Benchm8 applies strict pass/fail per business case. A model that handles six of eight refunds correctly still outscores one that handles none, and raw per-check results are stored so other groupings can be recomputed later.

#### Bongard labels above chance

Each Bongard puzzle asks the model to label four new panels as left or right. Guessing at random gets two of the four right on average, so Bongard labels only earn credit for beating chance: two or fewer correct labels earn 0, three correct earn 0.5, and all four correct earn 1. Writing $\ell_r$ for the number of correct labels out of four in run $r$:

$$
u^{\text{bongard}}_{r} = \max\!\left(0,\; \frac{\ell_r / 4 - 1/2}{1/2}\right). \tag{2}
$$

The December pilot scored labels and explanations separately and added their weighted contributions. All results in this paper use that method.

**Planned five-test trial.** For one practice pair outside the final set, the trial scorer multiplies the label credit in equation (2) by 1 for a correct or equivalent explanation, 0.5 for a partial explanation and 0 for a missing or unanimously incorrect explanation. Two judges independently compare the written rule with the reference, without seeing the subject’s identity or classifications. A disagreement or plausible alternative rule leaves the puzzle unscored pending review. For example, three correct labels and a partial explanation earn 0.25. Unlike the pilot, this lets judges withhold all puzzle credit even for four correct labels. The pilot’s 30% limit on judge influence therefore does not apply to these trial puzzles. We retain raw label accuracy separately.

### 4.2 The judge panel

In the pilot, some answers had no single exact wording, such as a written summary of a dataset or a Bongard rule stated in plain English. These are graded by a panel of three frontier judge models, one each from Anthropic, OpenAI and Google. Each judge sees a rubric (criteria such as "factual accuracy" or "key insight"), a reference answer supplied by the workflow, and the model's answer. It scores each criterion from 0 to 3 (missing, partial, mostly there, complete).

LLM judges are useful, but they carry documented biases: they can favour certain positions, longer answers, or text from their own model family, even though strong judges agree with humans more than 80% of the time [@zheng2023judging; @ye2025justice]. Controlling for length bias raised AlpacaEval's correlation with Chatbot Arena from 0.94 to 0.98 [@dubois2024lengthcontrolled]. Models can also recognise and prefer their own outputs [@panickssery2024self] or text that feels familiar to them [@wataoka2024selfpreference], and even with reference answers only large judges align well with humans [@thakur2025judging]. Using a panel from multiple model families agrees more closely with human graders than any single judge [@verga2024juries].

Benchm8 counters these biases in four ways. A three-vendor panel dilutes any single lab's style [@verga2024juries]. No judge scores a model from its own vendor, removing direct self-preference (so Anthropic, OpenAI and Google models are scored by two judges, and other vendors by three). A reference answer anchors every judge to the supplied evidence [@thakur2025judging]. Finally, the 0-3 scale gives each mark a clear meaning to encourage consistency, though we have not yet tested it against wider scales on Benchm8's rubrics.

In a subsequent audit we found that the payout reference omitted amounts that could be calculated from the input. Judges sometimes treated those amounts as unsupported. Excluding a judge from the same vendor does not correct an incomplete reference. The tables report the original pilot grades. We have not selectively adjusted scores or established that this issue favours a particular vendor.

For a pilot run $r$, let $\mathcal{J}_r$ be the set of eligible judges (two or three). Each judge $k$ awards $s_k$ marks out of a maximum $s_k^{\max}$ (3 per criterion). The run's judge score $\bar{q}_r$ is simply the average fraction of available marks awarded across the eligible judges, from 0 to 1:

$$
\bar{q}_r = \frac{1}{|\mathcal{J}_r|} \sum_{k \in \mathcal{J}_r} \frac{s_k}{s_k^{\max}}. \tag{3}
$$

A judge that fails to return a valid score is omitted from the average. Every business case in that run receives the same judged share.

### 4.3 Accuracy

In the pilot, we allocated at least 70% of each case’s weight to code checks and at most 30% to judges. If test $t$ has $P_t$ points for code checks and $J_t$ points for judged answers, its judge weight is $w_t = J_t / (P_t + J_t)$. The point allocations determine that limit. The accuracy of case $i$ in run $r$ blends the case's automatic credit $u_{i,r}$ (from Eq. 1, or Eq. 2 for Bongard) with the run's judge score $\bar{q}_r$:

$$
A_{i,r} = (1 - w_t)\,u_{i,r} + w_t\,\bar{q}_r, \qquad w_t = \frac{J_t}{P_t + J_t} \le 0.3. \tag{4}
$$

We rejected a higher 50% cap because it would leave half the score resting on the least repeatable part of the grading pipeline. In a Bongard puzzle, the judged rule statement carries $w_t = 1.5 / 5.5 \approx 27\%$.

Within each category, every business case counts equally. Category accuracy $A_g$ is the average of $A_{i,r}$ across all cases and all three runs in category $g$, and overall accuracy $A$ is the plain average of the three categories:

$$
A_g = \frac{\sum_{t \in g} \sum_{r=1}^{3} \sum_{i=1}^{n_t} A_{i,r}}{\sum_{t \in g} 3\,n_t}, \qquad A = \frac{A_{\text{bongard}} + A_{\text{data}} + A_{\text{tooluse}}}{3}. \tag{5}
$$

Tool use holds 29 business cases, data holds 24, and Bongard holds 20 (ten visual puzzles plus ten text twins). Averaging the three categories equally prevents tool use from dominating overall accuracy simply because it has more cases. The Benchm8 score (Section 4.5) weights categories deliberately by how much a failure matters.

### 4.4 Cost and speed

#### Token cost

A run's token cost is $c_r = T^{\text{in}}_r\,\pi^{\text{in}} + T^{\text{out}}_r\,\pi^{\text{out}}$, summing input and output tokens across every call to the subject model in that run, multiplied by its per-token prices. Reasoning tokens count as output tokens because providers bill them that way. Dividing total category token spend by the total number of business cases produced gives the mean token cost per case for category $g$:

$$
\bar{c}_g = \frac{\sum_{t \in g} \sum_{r=1}^{3} c_r}{\sum_{t \in g} 3\,n_t}. \tag{6}
$$

We use the mean because token bills add up: an expensive outlier run still costs real money at scale. Token prices are stored in configuration separate from raw token counts, so models can be re-priced at negotiated rates without rerunning any tests.

#### Model time (unscored in v1)

Benchm8 also records how long the workflow spends waiting for the model across all calls in a run, $\tau_r$, excluding time spent in simulated tools. For each category, we report the median seconds per business case, counting each run once per case it contains:

$$
\tilde{\tau}_g = \operatorname{median}\left(\frac{\tau_r}{n_t}\right). \tag{7}
$$

We use the median so a single congested API response does not skew the typical speed [@aaPerformanceMethodology], and we measure end-to-end wait time because a workflow must wait for the full reply before its next node runs. Model time is published as an unscored column in Table 4, because timing through external APIs mixes model speed with provider routing and load [@narayanan2023efficiency], and v1 routes some models directly and others through OpenRouter (Section 7).

### 4.5 Headline: the Benchm8 score

The headline number is the Benchm8 score, on a fixed scale from 0 to 1000 where higher is better:

- **1000** means every business case right, at zero token cost.
- **0** means every business case wrong, at zero token cost.

A model starts from 1000, loses points for every business case it fails (more for failures that matter more), and loses a small number of points for what it spends on tokens. Both ends of the scale are fixed by published constants, so a model's score depends only on its own runs; adding a new model never moves anyone else's score.

Under the hood, Benchm8 calculates an expected penalty per business case for each category: what the model spends on tokens, plus its failure rate $(1 - A_g)$ multiplied by a category *failure weight* $h_g$. The failure weight is a number on the same scale as token cost in USD, so a weight of 5 treats one failed business case as heavily as 5 USD of tokens. An optional speed weight $\lambda$ sits in the formula for future versions, set to 0 in v1 so speed does not affect the score:

$$
K_g = \bar{c}_g + \lambda\,\tilde{\tau}_g + (1 - A_g)\,h_g, \qquad K = \frac{K_{\text{bongard}} + K_{\text{data}} + K_{\text{tooluse}}}{3}. \tag{8}
$$

A model that fails every case for free has penalty $K_{\text{fail}} = (h_{\text{bongard}} + h_{\text{data}} + h_{\text{tooluse}})/3$, which equals $(1 + 5 + 5)/3 \approx 3.67$ under the v1 defaults. The Benchm8 score measures how far a model's penalty sits below total failure:

$$
S = 1000 \left(1 - \frac{K}{K_{\text{fail}}}\right). \tag{9}
$$

Because $\lambda = 0$ in v1, Eq. (9) simplifies to $S = 1000\,(A_h - \bar{c}/\bar{h})$, where $A_h$ is accuracy weighted by failure weight, $\bar{c}$ is mean category token cost per case, and $\bar{h}$ is the mean failure weight. Put plainly, the score is a failure-weighted accuracy out of 1000 minus a token-cost deduction: spending 0.0367 USD per case on tokens takes 10 points off the score. Data and tool use each carry 5/11 of the score and Bongard carries 1/11, unlike plain accuracy $A$ where each category carries a third. A model only scores below 0 if its token cost per case exceeds $\bar{h}A_h$ (at most 3.67 USD; the costliest v1 model spends 0.113 USD).

#### Design choices and default weights

Combining accuracy and cost into one number always embeds a judgement about how much a point of accuracy is worth against a cent of tokens. Eq. (8) makes that judgement explicit as the failure weight $h$. Counting both cost and failures per *business case* keeps them in the same unit: a test workflow is not a natural unit because the refund test contains eight requests while a Bongard test contains one puzzle.

In v1, data and tool-use cases carry $h = 5$ and Bongard puzzles carry $h = 1$. These are made-up numbers, not measured business costs. They express two judgements: that a broken data or tool-use case (a wrong refund, a missed SLA breach, a bad lead) matters five times as much as a missed visual puzzle, and that any failure matters far more than the fraction of a cent most models spend on tokens. All raw inputs are stored, so anyone can change $h$ or $\lambda$ in configuration and recompute the leaderboard without rerunning any model.

For any two models in a single category (with $\lambda = 0$) where model 1 is more accurate ($A_1 > A_2$) and more expensive ($\bar{c}_1 > \bar{c}_2$), they tie at the crossover failure weight:

$$
h^{*} = \frac{\bar{c}_1 - \bar{c}_2}{A_1 - A_2}. \tag{10}
$$

When failures matter more than $h^{*}$, the more accurate model wins; when failures matter less, the cheaper model wins. A model that is both cheaper and more accurate wins at every weight. Table 2 illustrates this with four hypothetical models: at $h = 5$, model C wins because it is 13 times cheaper than D for only 4 points less accuracy; once $h$ passes the crossover of 9.25 (as at $h = 10$), the most accurate model, D, takes the lead.

| Model | $A$ | Cost/case (USD) | $S$, $h = 2$ | $S$, $h = 5$ | $S$, $h = 10$ |
|---|---|----|----|----|----|
| A | 0.70 | 0.0003 | 700 | 700 | 700 |
| B | 0.82 | 0.002 | 819 | 820 | 820 |
| C | 0.91 | 0.03 | 895 | 904 | 907 |
| D | 0.95 | 0.40 | 750 | 870 | 910 |

: Worked example: Benchm8 score (0-1000, higher is better) for four hypothetical models in one category at three failure weights $h$, with $\lambda = 0$.

### 4.6 Reliability and uncertainty

Mean accuracy tells you how often a model succeeds on average, but a team running an unattended workflow also wants to know how consistently it passes on the same input. Following $\tau$-bench [@yao2024taubench], Benchm8 reports pass$^3$: the share of business cases that pass all code checks in all three runs. Writing $I_g$ for the set of cases in category $g$:

$$
\text{pass}^3_g = \frac{1}{|I_g|} \sum_{i \in I_g} u_{i,1}\,u_{i,2}\,u_{i,3}, \qquad \text{pass}^3 = \frac{\text{pass}^3_{\text{bongard}} + \text{pass}^3_{\text{data}} + \text{pass}^3_{\text{tooluse}}}{3}, \tag{11}
$$

where a Bongard case counts as passing ($u_{i,r} = 1$) only when all four query labels are right. Judged answers are excluded from pass$^3$, and cases are matched across runs by position.

Every published accuracy $A$ and Benchm8 score $S$ also carries a 95% confidence interval. To estimate how much a model's score depends on which specific tests happen to be in the suite, we use a bootstrap: we simulate 10,000 alternative versions of the suite by sampling within each category with replacement. We draw whole business tests and whole Bongard pairs, keeping all three runs of each test together. We take the middle 95% of resulting scores. Grouping by test avoids understating uncertainty on a small benchmark [@bowyer2025clt]. With only five tests each in data and tool use, these intervals are still approximate and likely too narrow; overlap alone cannot establish whether two scores differ significantly.

## 5. Experimental Setup

Version 1 evaluates eleven models (Table 3): six low-cost models, chosen to keep full runs affordable while refining the suite, and five frontier models from Anthropic (Claude Opus 5.5), OpenAI (GPT-6.2 Sol, GPT-6.3 Astra) and Google (Gemini 4 Carbon, Gemini 4 Neon). Prices are list prices retrieved on 17 December 2026 from OpenRouter for routed models and from vendor pricing pages for Claude Opus 5.5 and GPT-6.2 Sol.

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

The judge panel consists of three frontier models also under test: `anthropic/claude-opus-5.5`, `openai/gpt-6.2-sol` and `google/gemini-4-carbon`. Under the vendor rule (Section 4.2), each Anthropic, OpenAI and Google model is scored by the two judges from the other two labs, while DeepSeek and Qwen are scored by all three.

#### Harness and routing

All tests run on an n8n Cloud instance. n8n's Model Selector node routes each run to either the shared OpenRouter node (used by the six low-cost models, Gemini 4 Carbon, Gemini 4 Neon and GPT-6.3 Astra) or the native Anthropic or OpenAI node (used by Claude Opus 5.5 and GPT-6.2 Sol, with Sol called via OpenAI's Responses API). Gemini 4 Carbon runs through OpenRouter on every test because n8n's native Gemini node could not pass the Bongard images and omits reasoning tokens from reported usage, which would understate cost; its OpenRouter price matches Google's list price. Every model runs at its provider's default settings, including reasoning effort. On OpenRouter, those defaults appear to give GPT-6.3 Astra little or no reasoning: on one Bongard puzzle it produced about 45 completion tokens, compared to about 1,000 for GPT-6 Luna.

Every route sends identical prompts through the same nodes, with a 5-minute timeout and up to two retries per model call. Data tests use n8n's Basic LLM Chain node. Bongard and tool-use tests use the AI Agent node, with Bongard panels loaded from Google Drive and simulated tools implemented as n8n sub-workflows returning pre-written data. We considered n8n's newer first-class Agents (standalone agent entities separate from the workflow AI Agent node) and left them out of v1: they currently block image attachments on OpenRouter, DeepSeek and Alibaba, and they add roughly 20,000 tokens of system prompt per call, which would distort token cost on short tasks.

#### Runs and sampling

All results use the December pilot, stored as suite v1 and first frozen on 17 December 2026. Each model runs every test three times, giving 990 subject runs across eleven models (11 models $\times$ 30 tests $\times$ 3 runs) plus judge calls. Each pass through the suite covers 73 business cases: 24 data cases, 29 tool-use cases and 20 Bongard cases (ten visual puzzles and ten text twins). These 990 accepted runs determine the scores. In addition, an earlier 90 runs of Gemini 4 Carbon through n8n's native Gemini node were superseded and excluded, though their raw records are kept. Scoring uses failure weights $h = 5$ for data and tool use, $h = 1$ for Bongard, $\lambda = 0$, and 10,000 bootstrap resamples (seed 20261217).

Hosted models vary between runs even at temperature 0 (asking the model for its most consistent, least random output): Atil et al. observed accuracy swings up to 15% across repeated runs [@atil2025nondeterminism], and agent trajectories can diverge within the first few percent of tokens [@bjarnason2026randomness]. We request temperature 0 wherever a model accepts it; models that reject a temperature parameter, as many reasoning models do, run at provider defaults, and the setting is logged on every run. Three runs balance reliability against release-day run cost (AutomationBench 1.5 uses five [@zapier2026automationbench15]).

## 6. Results

Four findings stand out from suite v1:

- **Top four scores overlap.** Claude Opus 5.5 leads with a Benchm8 score of 930, followed by GPT-6.2 Sol (924), GPT-6.3 Astra (914) and the strongest low-cost model, DeepSeek V4.1 Flash (910). All four 95% confidence intervals overlap, and we have not tested the paired differences between their scores.
- **Failures matter far more than token price.** Token cost per case varies about 160-fold across models, yet deducts at most 31 points from any 1000-point score. The leading frontier models cost more per token than low-cost models, but avoid enough failed business cases to lead.
- **Bongard puzzles separate models sharply.** Five of the six low-cost models score 52-68% on the drawings, whereas the frontier models and Gemini 3.8 Flash score 82-90%. Only GPT-6.3 Astra labels every puzzle right in all three runs.
- **Most models perform similarly on drawings and text.** Only Qwen4 35B shows a representation gap whose confidence interval excludes zero, scoring 14.8 points higher on text than on drawings.

Table 4 and Figure 2 present the full v1 results across all eleven models, and Table 5 breaks down Bongard accuracy into visual and text forms.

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

: Benchm8 v1 results for eleven models, ranked by Benchm8 score (0-1000, higher is better). Failure weights are 5 for data and tool use and 1 for Bongard, with $\lambda = 0$. $\uparrow$ marks columns where higher is better and $\downarrow$ where lower is better; the best value in each arrowed column is bold. Model time $\tilde{\tau}$ is an unscored column and is not strictly comparable between direct APIs and OpenRouter (Section 7). Gemini 3.5 Flash Lite's 0.6 s time reflects empty replies, and Gemini 4 Neon's cost omits three timed-out runs that logged no tokens. Accuracies are in %; $A_{\text{bongard}}$ averages visual and text accuracy; $\bar{c}$ and $\tilde{\tau}$ are means of the category per-case figures; 95% confidence intervals are bootstrapped by test.

![Accuracy against token cost per business case for the eleven models. Cost runs from cheaper on the left to more expensive on the right on a log scale, so equal distances mean equal multiples of cost. Vertical bars show 95% confidence intervals for accuracy; labels give each model's Benchm8 score (0-1000, higher is better). Models towards the top left are accurate and cheap. The vertical axis is plain accuracy $A$ (equal category weights), whereas the score weights data and tool use five times as heavily as Bongard, so vertical height does not match the score ranking. Token cost varies about 160-fold yet deducts at most 31 points from any score.](figures/cost-accuracy.png){width=85%}

#### How the models rank

Claude Opus 5.5 leads at 930 (95% CI 908-946), ahead of GPT-6.2 Sol (924, 897-952), GPT-6.3 Astra (914, 881-947) and DeepSeek V4.1 Flash (910, 873-934). Because all four intervals overlap, v1 cannot separate them. Qwen4 35B (867) and Gemini 3.8 Flash (858) also overlap DeepSeek. Gemini 4 Carbon (833) has a wide interval (729-906) that reaches GPT-6.2 Sol, GPT-6.3 Astra and DeepSeek, though not Claude Opus 5.5. Claude Haiku 5.5 (813), Gemini 4 Neon (789) and GPT-6 Luna (738) trail behind, and Gemini 3.5 Flash Lite (163) sits far at the bottom.

Plain accuracy and the Benchm8 score disagree on the top three because the score weights data and tool use five times as heavily as Bongard and deducts token cost. GPT-6.3 Astra is the most accurate (91.5%) and most reliable (pass$^3$ = 0.96) model, yet ranks third: its data accuracy (86.4%) trails Opus (91.7%) and Sol (88.3%), and its tokens deduct 9 points. Similarly, GPT-6.2 Sol (90.8% accuracy) edges out Claude Opus 5.5 (90.3%) overall because Sol is stronger on Bongard (85.8% against 80.8%), while Opus leads on data (91.7% against 88.3%), which carries five times the weight. The same weighting places Gemini 4 Carbon seventh (strongest on Bongard at 90.4%, weaker on data at 81.3% and second costliest at 0.0832 USD per case) and Gemini 3.8 Flash sixth (81.1% on tool use, compared to 89-99% for nine other models).

Rankings therefore depend on the failure weights. Setting all three weights to 5 moves GPT-6.3 Astra to first (909, ahead of GPT-6.2 Sol at 906 and Claude Opus 5.5 at 898) and drops DeepSeek V4.1 Flash from fourth to sixth. Within Bongard alone, Eq. (10) shows Gemini 3.8 Flash beats DeepSeek at any failure weight above 0.07; within tool use, DeepSeek is both cheaper and more accurate, so it wins at every weight. Across the whole suite, token cost per case runs from 0.0007 USD (Gemini 3.5 Flash Lite; 0.0008 USD for GPT-6 Luna among working models) to 0.1131 USD (Gemini 4 Neon), taking at most 31 points off any model (31 for Neon, 23 for Carbon, 9 for Astra, 8 for Opus, and 6 or fewer for every other model). Failed cases drive almost all of the spread.

#### Bongard puzzles and the representation gap

Five of the six low-cost models scored between 52% and 68% on the visual puzzles and 51% to 74% on the text twins. The five frontier models and Gemini 3.8 Flash did better, reaching 82-90% visual and 80-92% text, yet most still missed 8-20% of available credit. Only GPT-6.3 Astra labelled every puzzle correctly across all three runs in both forms, and even it lost points on the judged rule statements (89.6% visual, 89.3% text). On the visual sheets, the five weaker models passed at most 4 of the 10 puzzles in all three runs, compared to 9 or 10 for each of the stronger six. Because labels are scored above chance (Eq. 2), random guessing earns only about 19% of label credit, so these scores reflect genuine but incomplete rule finding, consistent with earlier Bongard studies [@malkinski2025reasoning; @wust2024wonderland].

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

: Bongard accuracy (%) on the ten visual problems and their text twins. The representation gap is visual minus text accuracy in percentage points: a negative gap means the model did better reading the drawing scripts than looking at the pictures. The bootstrap resamples whole puzzle pairs, keeping repeats together.

Table 5 compares input formats. Only Qwen4 35B has a representation gap whose confidence interval excludes zero, scoring 14.8 points higher on text, though across eleven intervals one such result could still arise by chance. DeepSeek V4.1 Flash points in the same direction (16.0 points better on text), but its interval spans $-43.2$ to $+11.1$ and includes zero. For the other nine models, including all five frontier models, the gap sits within 5.5 points of zero. Even when given text scripts, none of the five weaker models catches up to the stronger six. Because ten puzzles is a small sample (one puzzle shifts accuracy by up to 10 points), the weaker models' intervals span 29 to 56 points, so a larger puzzle set is needed to confirm these gaps.

#### Reliability and notable failures

Three-run reliability (pass$^3$) spans 0.16 to 0.96. GPT-6.3 Astra (0.96), GPT-6.2 Sol (0.94) and Claude Opus 5.5 (0.92) repeat almost every deterministic success, followed by Gemini 4 Neon (0.89) and Gemini 4 Carbon (0.84). Claude Haiku 5.5 and GPT-6 Luna both score 0.59 on pass$^3$ despite mean accuracies of 74.3% and 71.7%, showing that many of their passes do not repeat consistently. Note that pass$^3$ can exceed mean accuracy (as for GPT-6.2 Sol at 0.94 against 90.8%) because pass$^3$ ignores judged rubric scores, which pull accuracy down. On data tests, DeepSeek V4.1 Flash and Gemini 3.8 Flash passed every case in all three runs.

Two models suffered operational failures worth separating from pure capability:

- **Gemini 4 Neon timed out on Payout reconciliation.** Despite strong Bongard (88.9%) and tool-use (97.9%) scores, Neon hit the 5-minute model timeout (with two retries, about 15 minutes per run) on all three runs of the Payout reconciliation test. Those runs scored 0 and logged no tokens, dragging its data accuracy to 64.7%, giving it the widest confidence interval of any model (610-925), and leaving its reported token cost (0.1131 USD per case) understated.
- **Gemini 3.5 Flash Lite returned empty answers on tool use.** Flash Lite scored 0% across all 15 tool-use runs, finishing after two to four calls with under 50 output tokens and an empty final reply, consistent with malformed tool calls through n8n's AI Agent node and OpenRouter. It also scored 25.4% on data, so its poor overall score does not rest on tool use alone. We report its score as measured because a customer using the same route would hit the same failure.

#### Does Bongard accuracy predict business accuracy?

Models that performed well on Bongard puzzles did not reliably perform better on data and tool-use tasks; with only eleven models, there is no clear statistical link either way. Measuring rank correlation across the eleven models gives Spearman $\rho = 0.23$ for combined Bongard accuracy against mean business accuracy ($-0.03$ excluding Flash Lite's tool-use failure). Split by form, visual accuracy gives $\rho = 0.05$ ($-0.13$ without Flash Lite) and text accuracy gives $\rho = 0.28$ ($0.04$ without Flash Lite). With eleven models, nothing below $|\rho| \approx 0.62$ (0.65 for ten) is statistically significant at the 5% level.

## 7. Discussion and Limitations

#### Why one headline score

The Benchm8 score condenses accuracy and cost into one number using one explicit judgement: the failure weights $h$. Reliability is reported next to it as pass$^3$, while context length and safety are not exercised enough by v1 to score fairly. Kapoor et al. recommend plotting the cost-accuracy trade-off rather than choosing one fixed weight [@kapoor2025agents]. We keep a single headline number because teams want a concise summary, plot cost against accuracy right next to it (Figure 2), and let readers change $h$ and $\lambda$ in configuration to rescore without rerunning any model. Because rankings shift with $h$ (Table 2 and Section 6), teams picking a model for a specific workflow should adjust the weights to match their stakes and inspect per-category accuracy.

#### Limitations

Version 1 is small and early, with several clear limits:

- *Small test coverage.* Ten business tests and ten visual puzzles with their text twins cover only a slice of workflow automation, and a single test can swing a category score. Document extraction, long-context work and multi-agent handoffs are not yet covered.
- *Model pool.* Eleven models from five labs are tested in v1; more frontier and open-weight models will follow.
- *Provisional failure weights.* Because token cost deducts at most 31 points, the weights of 5 and 1 drive most of the score and can change the top ranking (Section 6). They are made-up numbers rather than measured costs, and one weight per category ignores that a broken payout reconciliation costs more than a mislabelled ticket, or that silent errors cost more than obvious ones. Treating $1 - A_{i,r}$ as the failure probability is also an approximation when judged answers receive partial credit.
- *Bongard's role and visual scope.* Bongard carries a third of plain accuracy and 1/11 of the Benchm8 score, yet showed no clear correlation with business-task accuracy in v1. Ten LOGO line-drawing puzzles are also a narrow visual sample that may not transfer to photographs or scanned documents, and are too few to rule out representation gaps for most models [@zhang2024visualdeductive].
- *Synthetic data and no code tool.* Invented records are cleaner than messy production data, so absolute accuracy is likely higher than in real deployments [@wu2025tablebench]. Giving data tests no code tool also penalises models for weak mental arithmetic when a real workflow could attach a Code node.
- *Unscored speed and provider routing.* Model time is published as an unscored column ($\lambda = 0$) because direct vendor APIs and OpenRouter routes are not comparable, and latency fluctuates with load. OpenRouter also routes calls across providers that can differ in speed and occasionally in quantisation (compressed model versions that can slightly reduce accuracy) [@narayanan2023efficiency].
- *Judge panel overlap and bias.* The three judges are also frontier models under test. Vendor exclusion prevents self-scoring, but each frontier model is graded by two direct competitors and receives a noisier two-judge mean. Reference answers and the 30% cap limit bias, but length bias [@dubois2024lengthcontrolled] and familiarity bias [@wataoka2024selfpreference] are not eliminated, and judge marks have not yet been checked against human graders.
- *Timeouts and provider defaults.* Fixed 5-minute timeouts penalised Gemini 4 Neon on Payout reconciliation, and OpenRouter's defaults appeared to run GPT-6.3 Astra with minimal reasoning. Results reflect each model under its default serving setup, not necessarily its maximum capability.
- *Sampling noise and ceiling effects.* Models that reject temperature 0 may vary more across runs, and nondeterminism tracks provider load [@he2025nondeterminism]. Three runs and five tests per business category yield rough reliability estimates and approximate bootstrap intervals. Meanwhile, four frontier models already score 97.9-98.6% on tool use, meaning that category is near its ceiling.
- *Harness limits.* Version 1 tests the Basic LLM Chain and AI Agent nodes rather than n8n's first-class Agents, and simulated tools return fixed data rather than reactive shared state [@barres2026tau2bench].

#### Follow-up validation

The planned five-test trial combines a practice Bongard pair with Payout reconciliation, SLA business hours and Meeting scheduling. On the three business tests, code checks grade structured results. Judges assess only the usefulness and clarity of the summary or email. Reviewers must still compare factual claims in the prose with the underlying records.

A preliminary check with two judges failed validation when one judge expanded the criterion names. The check also changed the answer by adding a verified amount, which could itself improve clarity. It therefore cannot establish whether judges penalise details missing from their brief. A controlled repeat would hold the answer fixed and vary only whether the brief includes the amount. The five-test trial has yet to run.

#### Future work

A separate prototype generates invoices labelled by a hidden policy. We plan to compare models’ raw visual label accuracy with their accuracy on unseen invoice decisions, using deterministic data-analysis results as a baseline. This experiment is outside the headline score. The pilot correlations in Section 6 concern existing business workflows and do not test this hypothesis.

Other planned extensions include a harder held-back test slice to separate frontier models; expanding the model roster; grounding failure weights in real customer operations data; scoring speed for interactive workflows ($\lambda > 0$); testing first-class Agents once they support images across providers; pinning OpenRouter providers; and calibrating the judge panel against human graders.

## 8. Conclusion

Benchm8 measures what a new language model actually delivers inside n8n workflows. It evaluates three jobs AI steps perform in practice (data analysis, multi-step tool use and visual rule finding) through the exact nodes customers use, pairs freshly generated Bongard puzzles with text twins to compare input formats, and grades business cases strictly with code checks and a capped cross-vendor judge panel. By combining accuracy and token cost onto a fixed 0-1000 scale anchored to published constants, Benchm8 lets teams price, run and rank a newly released model on release day without shifting any existing score on the leaderboard.

## References

## Appendix A. Data and tool-use tests

The ten pilot Bongard pairs comprise 20 tests drawn from the pool described in Section 3.3 and are not listed individually. Expected answers are omitted for all tests.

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
