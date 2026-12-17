# Benchm8: measuring what a new model does for your n8n workflows

*Version 1 draft, December 2026*

## The question

When a lab releases a model, the launch post reports scores on public benchmarks: graduate-level science, competition maths, coding. Those scores rank models on general capability. They don't answer the question an n8n customer asks on release day:

> As a customer, how will new model X from company Y improve the business processes I run in n8n?

Benchm8 is built to answer that question. Each test is an n8n workflow modelled on work people automate: inferring a rule from a few examples, analysing a batch of orders or tickets, and calling tools to finish a task. Every model runs the same tests through the same n8n nodes customers use. Benchm8 reports accuracy, cost and speed separately, and combines them into one headline score with fixed reference points, so a score published today still means the same thing after ten more models have been added.

This paper describes what v1 tests, how it scores, why we made each design choice, and how Benchm8 relates to existing benchmarks.

## Three pillars: accuracy, cost and speed

An automation runs thousands of times, often without a person watching. A team choosing a model for a workflow weighs three things:

- Accuracy: how often the model produces the right result.
- Cost: what one run of the task costs.
- Speed: how long the workflow waits for the model.

The ideal model is 100% accurate, costs nothing and answers instantly.

**Why these three.** They are the three numbers a team trades off when it picks a model for a production workflow, and all three can be measured without opinion. Most leaderboards report accuracy alone and leave cost and speed to a separate page, if they report them at all. That ranks models for a buyer with no budget and no latency limit. For a workflow that runs on every inbound ticket, a model that is 3 points more accurate but 20 times more expensive is usually the wrong choice, and an accuracy-only table hides that.

**Alternatives we considered.** We considered adding reliability (variance between runs), context length and safety as further pillars. Reliability is reported alongside the score from the per-run data rather than folded into it (see *Runs and variance*). Context length and safety matter, but v1's tests don't exercise them enough to score them fairly. We also considered reporting only a Pareto chart of accuracy against cost, as Artificial Analysis does on its site. A chart is the better tool for exploring trade-offs. A single number is still what people quote, so we publish both: the three pillars and a headline score.

## What v1 tests

Version 1 has three categories and 20 tests: ten Bongard problems and five tests each for data analysis and tool use. The categories were chosen because they map onto the three jobs an AI step most often does inside an n8n workflow: infer a rule from examples and apply it, analyse or transform a batch of data, and act through tools.

### 1. Visual rule induction (Bongard problems)

#### What a Bongard problem is

Bongard problems come from the Soviet computer scientist Mikhail Bongard. His collection of 100 puzzles first appeared in an appendix to his 1967 Russian book on pattern recognition and reached English readers in the 1970 translation, *Pattern Recognition* [@bongard1970; @wikipediaBongard]. Each puzzle shows twelve panels split into two groups of six. Every panel on the left satisfies a rule and every panel on the right breaks it. The solver has to state the rule: "the left panels all contain a closed curve", for instance.

Douglas Hofstadter brought the problems to a wide audience in *Gödel, Escher, Bach*, where he wrote that "the skill of solving Bongard problems lies very close to the core of 'pure' intelligence, if there is such a thing" [@hofstadter1979; quoted in @wikipediaBongard]. Machine learning research has since built benchmarks on the same format:

- **Bongard-LOGO** (Nie et al., NeurIPS 2020) generates thousands of problems from shapes drawn in the LOGO action language, to measure the gap between machine pattern recognition and human concept learning [@nie2020bongardlogo].
- **Bongard-HOI** (Jiang et al., CVPR 2022) uses natural photos of human-object interactions to test few-shot visual reasoning [@jiang2022bongardhoi].
- **Bongard-OpenWorld** (ICLR 2024) moves to free-form real-world concepts and tests vision-language models and LLMs directly. Its best reported approach reached about 64% accuracy, against 50% for guessing [@wu2024bongardopenworld].
- **Bongard in Wonderland** returns to Bongard's original 100 problems. The best model in the paper, o1, solved 43 of them, and models missed concepts humans find trivial, such as spirals [@wust2024wonderland].
- **Reasoning limits of multimodal LLMs.** Małkiński, Pawlonka and Mańdziuk tested eight multimodal LLMs on three Bongard datasets. The models had some success on the real-world image sets (Bongard-HOI and Bongard-OpenWorld) and struggled with the classic synthetic problems. Re-rendering the classic concepts as real-world images (Bongard-RWR) didn't close the gap, so the authors attribute it to limits in abstract visual reasoning rather than to the synthetic drawing style [@malkinski2025reasoning].
- **Bongard-RWR+** scales that idea to 5,400 problems with generated realistic images, checked by people. Vision-language models recognised coarse concepts but consistently struggled with fine-grained ones [@pawlonka2026rwrplus].

On the solver side, Depeweg, Rothkopf and Jäkel induce rules in a formal visual language using Bayesian inference. They add pragmatic constraints, since Bongard chose his examples to communicate the concept rather than at random, and their system solves more of the original problems than earlier approaches [@depeweg2024solving]. That framing, a concept as a short program over visual primitives, is also how the Bongard-LOGO generator builds problems.

What these benchmarks share is the task: infer a rule from a handful of positive and negative examples, then apply it.

#### The Benchm8 version

Each Bongard test is one problem in the classic format: six panels on the left that follow a rule, six on the right that don't, and four new query panels. The model labels each query panel left or right, then states the rule in words.

Scoring follows the general rules below. Each query label is a deterministic check worth 1 point, 4 points in all. A judge panel scores the stated rule against the reference rule recorded when the problem was generated, worth 1.5 points. The judge's share is $1.5 / 5.5 \approx 27\%$, under the 30% cap. With ten problems per suite version, the category carries 40 label points and 15 judge points. The rule is judged because labels alone are a weak signal: each label is a binary choice, so a model guessing at random expects 2 of the 4 check points. Correct labels with a wrong rule usually mean luck or a shortcut, and the judged rule separates those from real solutions.

#### Why images

We kept the classic visual format for three reasons:

1. Visual abstraction plus few-shot rule induction is where models have historically been weakest. The results above show it: the best model in Bongard in Wonderland solved fewer than half of the original problems [@wust2024wonderland], Bongard-OpenWorld's best result sat about 14 points above chance [@wu2024bongardopenworld], and multimodal LLMs struggled most on the synthetic, line-drawn problems closest to Bongard-LOGO's [@malkinski2025reasoning]. A category where current models still fail separates them, where one they all pass at 95% would not.
2. Many business processes start with images: receipts, scanned forms, product photos, screenshots in support tickets. A model that can't spot what a set of pictures has in common will struggle to sort them by an unwritten rule.
3. All six v1 models accept image input through OpenRouter, so the category doesn't exclude anyone.

The trade-off is that a visual test mixes perception with reasoning. When a model fails, it may not have seen the spiral, or it may have seen it and missed the rule. The judged rule statement helps tell these apart, since the model's description shows what it noticed. Images also cost more tokens than text, which counts against a model in the cost pillar. We think that is fair, since a customer sending images pays the same.

#### Where the problems come from

Every Bongard problem in v1 is generated with NVIDIA's Bongard-LOGO generator, released under the MIT licence [@nie2020bongardlogo; @nvlabsBongardLogoRepo]. The generator draws each panel from a program in the LOGO action language, so every problem comes with an exact ground truth: the concept that separates the two sides is known by construction, not inferred by whoever made the puzzle. We run it with fresh seeds. None of the problems comes from the published Bongard-LOGO dataset, which is public and may be in training data. The generator code and the copyright and MIT licence notice are kept with our fork in the repository under `tools/bongard-logo/`.

Bongard-LOGO defines three problem types: free-form shapes, basic shapes, and abstract attributes such as convexity or symmetry. We made two changes to the generator:

- Stroke textures no longer differ between the two sides. In Bongard-LOGO's free-form problems, a texture difference can give away the side without the solver working out the shape concept, which is a known shortcut in that dataset.
- Candidate problems with borderline labels, where a panel sits close to the concept boundary and a careful human could reasonably disagree, are dropped.

**A pool, a fixed selection and rotation.** We generate a pool of 100 problems once and store it privately. A manifest of the pool is kept in the repository with the generator. Each suite version uses a fixed, stratified selection of ten problems across the three types. Later versions rotate in problems from the pool that haven't been used yet.

**Why generate rather than draw by hand or reuse classic problems.** A generator gives exact answers, makes a large pool cheap, and lets the type mix be controlled. **Why a private pool with rotation.** Problems that are never published can't leak into training data. Rotating unused problems into each new version means a model can't benefit from having seen an earlier version's problems, and it gives us fresh problems when the current ones saturate. **Why ten fixed problems per version.** A fixed selection keeps scores comparable within a version. Ten problems, stratified by type, is enough to cover all three types while keeping the cost of a full run low. The alternative, sampling problems at random per run, would add problem-to-problem variance to every comparison.

**Classic problems were tried and dropped.** During development we tested Bongard's original problems. The ones we tried were too easy: all six v1 models solved them, and Claude Sonnet 5.5 recognised one by its number in Bongard's collection. That contrasts with the low scores on the same problems in Bongard in Wonderland [@wust2024wonderland] and points to recall: classic problems and their solutions are widely published online, so a score on them measures memory as much as reasoning.

#### How the solver runs

The solver is an AI Agent node in an n8n workflow, connected to the same OpenRouter "Subject Model" node used in the other categories. The model is the only thing that changes between runs. The test workflow loads the problem panels from a Google Drive folder and passes them to the agent as images. The expected labels and the reference rule are stored in the test workflow and never reach the agent.

**Why the AI Agent node and not n8n's first-class Agents.** We first planned to use n8n's first-class Agents, one per model. Two problems ruled them out for v1. Every v1 model accepts images through OpenRouter, but n8n's first-class Agents currently treat the OpenRouter, DeepSeek and Alibaba providers as accepting no attachments, so images never reach those models. In a live test the Agent returned "This model cannot read files of type image/png". Through an Agent, the category couldn't run on any OpenRouter model, and the DeepSeek and Qwen models would be excluded on any route. First-class Agents also add roughly 20,000 tokens of system prompt to every call, which would dominate the cost of a short Bongard task and distort the cost pillar. The AI Agent node with the shared Subject Model node passes images through and keeps cost and speed measured the same way across all three categories. Testing first-class Agents is future work, once they accept image attachments on these providers and their prompt overhead can be measured separately.

#### The parked text variant

An earlier design used business records instead of images: six records that follow a hidden rule, such as which invoices a finance team escalates, six that don't, and four to classify. It is parked for v2. It may return because it maps directly onto a common business task, applying an approval, qualification or escalation rule that nobody wrote down, and because it isolates rule induction from perception.

### 2. Data execution and analysis

The model receives 50 to 200 synthetic items shaped like the data in real n8n templates: orders, support tickets, leads. It has to compute figures, flag rows that match a condition and summarise what it finds.

**Why.** This is the work people hand to a model when they would rather not write a Code node: "total the refunds by region", "which customers ordered twice this week". It tests whether a model can hold a batch of records in context and compute over it without dropping or inventing rows, a common way for models to fail in production. The batch sizes are big enough to rule out eyeballing and small enough to fit any current model's context window.

After calibration (see *Calibration* below) the category includes harder challenge tests: reconciling a payout report against orders, refunds and fees (payout-reconciliation); computing support response times in business hours across three time zones, with holidays (sla-business-hours); and replaying an inventory ledger to find the true stock position (inventory-ledger-replay). Each has a single right answer that takes several dependent steps to reach, where an early slip carries through.

### 3. Multi-step tool use

The model gets a business task and a set of fake tools, such as reading an email, looking up a contact, creating a task and scheduling a meeting. It has to call the right tools, in a workable order, with the right arguments.

**Why.** Agent workflows that call tools are a large and growing share of AI use in n8n, and they fail in ways single-call tests don't catch: wrong tool, right tool with a wrong argument, or a task abandoned halfway. The tools return canned data, so every run starts from the same state and the final result can be checked exactly. Real APIs would make runs depend on the state of a live system and on the network, which would make scores impossible to reproduce.

The calibrated suite includes three challenge tests. In refund-desk the model works through a queue of refund requests against policy. In renewals-sweep it processes a batch of upcoming renewals. In install-reschedule it rebooks installation appointments, and one calendar hold fails partway through, so the model has to notice the failure and re-plan rather than report success.

Each tool-use test contains several business cases: one lead, one refund, one ticket. Scoring is all-or-nothing per case, explained under *Deterministic checks first*.

## How tests are written

### Synthetic data

In the data and tool-use categories, all records, emails and contacts are invented for the test. Bongard problems are generated (see above).

**Why.** Real customer data can't be used, for privacy reasons. Public datasets have the opposite problem: they are likely in the training data, so a model may recall answers rather than work them out. Fresh synthetic content avoids both. The alternative, anonymised real data, carries re-identification risk and still leaks the structure of real customers' businesses. The cost of synthetic data is realism: invented records are cleaner and more regular than real ones (see *Limits of v1*).

### Hidden answers

Each test is a workflow with its expected answers stored inside it, in nodes the model never sees. The model receives the task. The workflow grades the answer.

### Deterministic checks first

Wherever an answer has a right value (a total, a set of flagged rows, a tool called with the right email address) a plain check scores it, with no model involved. Each check carries a fixed number of points. A wrong or unparseable answer scores zero on that check and the test carries on. A provider error scores zero on every check and is recorded as an error.

**Why.** Deterministic checks are free, instant, reproducible, and anyone can audit them. Model judges cost money, drift when the judge model changes, and carry known biases (see *The judge panel*).

**Why partial credit across cases, but all-or-nothing within a case.** Each test is split into business cases: in tool use, one lead, one refund or one ticket; in the data and Bongard categories, each check is its own case. A case earns its points only if every check for that case passes. Points still add up across the cases in a test.

We started with partial credit per check and changed it after the pilot, for two reasons. First, a business process done almost right is still wrong: a refund issued to the right customer for the wrong amount, or a meeting booked without the invite being sent, needs a person to fix it, and scoring it at 80% overstates the model. Second, per-check credit compressed the scores. In the pilot, mid-range models landed between 90% and 100% on tool use because most checks on each case were easy, and the one hard check that separated them was a small share of the points.

Zapier's AutomationBench takes the strict view further: a task counts only if every assertion passes [@zapierAutomationBenchRepo; @shepard2026automationbench]. We apply the same rule per case rather than per task. With five tests per category, whole-task pass/fail would put each category score in steps of 20 points, and one flaky check would swing the result. Per-case scoring keeps the standard that a case is either done or not, while a model that handles three of four refunds correctly still scores better than one that handles none. Every check result is stored per run, so a strict whole-task pass rate can be computed from the same data.

### Calibration

A test only earns its place if it tells models apart. Our first test versions were too easy: in the pilot, most cheap models scored close to 100% on tool use. This is saturation, a well-known failure mode of benchmarks. Once most models hit the ceiling, differences between them disappear into noise, and the benchmark stops answering the question it was built for. Public benchmarks such as MMLU [@hendrycks2021mmlu] and GSM8K [@cobbe2021gsm8k] saturated within a few years of release.

Each test now has to pass two conditions:

1. A strong reference model must score at least 90%. This shows the test is fair: the task is solvable from what the model is given, the expected answer is right, and the checks don't penalise valid answers.
2. Cheap models should spread out, rather than cluster at the top or the bottom.

Tests that failed the second condition were replaced with harder challenge tests, listed under each category above. Calibration happens before a suite version is frozen. Replacing a test after the freeze makes a new suite version (see *Versioning*).

The trade-off is that calibrating against the current models ties the suite's difficulty to today's models. As models improve, tests will saturate again and need replacing in a later version.

### A judge for what checks can't score, capped at 30%

Some answers have no single right form, such as a stated rule or a written summary. Those go to a panel of judge models. The judge can account for at most 30% of a test's points.

**Why a cap at all.** Without a judge, we could only test answers with a single right value, which would drop the rule statement and every summary. Without a cap, a test could become mostly a measure of judge opinion. At 30%, at least 70% of every test's points come from checks that give the same result on every rerun, so judge noise can move a test score by no more than 30 points and in practice moves it by far less. We considered 50%, which would allow richer open-ended tasks, and rejected it because it would make half the score depend on the least reproducible part of the pipeline.

## The judge panel

Judged answers are scored by three strong models, one each from Anthropic, OpenAI and Google. Each judge receives a rubric of criteria, a reference answer written with the test, and the answer under test. It scores each criterion from 0 to 3.

**Why three vendors.** LLM judges are known to favour certain answers. Zheng et al. found position bias, verbosity bias and self-enhancement bias in LLM judges, while strong judges still agreed with human preferences more than 80% of the time [@zheng2023judging]. Panickssery et al. showed that models can recognise their own outputs and rate them higher [@panickssery2024self]. Averaging across vendors dilutes any single vendor's house style.

**Why a judge never scores its own vendor.** Self-preference is the bias most likely to distort a leaderboard of vendors, so we remove it at the source. A model from one of the three judging vendors is scored by the other two, and every other model by all three. Those vendors' models get a two-judge mean, which is slightly noisier. We accept that over letting a judge mark its own vendor's work.

**Why a reference answer and a 0 to 3 scale.** A reference anchors the judge to what the test author meant, rather than to the judge's own idea of a good answer. A coarse scale ("missing", "partial", "mostly there", "complete") gives more consistent marks than ten-point or hundred-point scales, where judges spread scores without real discrimination.

**Alternatives.** A single judge is cheaper but leaves vendor bias in place. Human graders are the gold standard, but they cost too much and are too slow for scoring a model on the day it ships.

## Runs and variance

Each model runs each test three times. Benchm8 requests temperature 0. Where a model doesn't accept a temperature setting, as with many reasoning models, the provider default applies. The temperature used is recorded with every run.

**Why three runs.** Model outputs vary between runs, even at temperature 0, because of batching and hardware nondeterminism on the provider side. One run can't separate a model's ability from luck. More runs give tighter estimates: AutomationBench 1.5 runs each task five times and scores only tasks solved on all five [@zapier2026automationbench15], and $\tau$-bench introduced pass$^k$, the chance that all $k$ trials succeed, to measure reliability [@yao2024taubench]. Three runs is a compromise between that rigour and the cost and time of scoring a new model on release day: 60 model tasks plus judge calls. Per-run results are stored, so the spread between runs is visible next to every mean.

**Why temperature 0 where possible.** It lowers run-to-run variance, which matters with only three runs. The alternative is to run every model at its provider default, which is closer to how many customers use models, but would mean each model is scored under different sampling settings with more noise. Some models only accept their default, so we can't apply one setting to everyone. Recording the temperature per run shows which models ran under which setting.

### Accuracy

A test is split into business cases $i = 1, \dots, n$. Case $i$ is worth $P_i$ points and has a set of checks $X_i$. In run $r$ the case scores its points only if every one of its checks passes, so the check points scored are

$$
p_r = \sum_{i=1}^{n} P_i \cdot \mathbf{1}\!\left[\,\text{every check } x \in X_i \text{ passes in run } r\,\right], \qquad P = \sum_{i=1}^{n} P_i,
$$

where $\mathbf{1}[\cdot]$ is 1 when the condition holds and 0 otherwise. In the data and Bongard categories each check is its own case, so this reduces to summing the points of passed checks. Let $J$ be the judge points available (zero if the test has no judge) and $\bar{q}_r$ the judge fraction. Run accuracy is

$$
a_r = \frac{p_r + \bar{q}_r \, J}{P + J}, \qquad J \le 0.3\,(P + J).
$$

The judge fraction is the mean over the eligible judges $K_r$ (the panel minus any judge from the subject model's vendor), where judge $k$ awards $s_k$ out of a possible $m_k$ (three points per rubric criterion):

$$
\bar{q}_r = \frac{1}{|K_r|} \sum_{k \in K_r} \frac{s_k}{m_k}.
$$

A model's accuracy is averaged in two steps. Within a category $g$, the category accuracy $A_g$ is the mean of $a_r$ over all runs $R_g$ of that category's tests. Overall accuracy $A$ is the mean of the three category accuracies:

$$
A_g = \frac{1}{|R_g|} \sum_{r \in R_g} a_r, \qquad A = \frac{1}{3} \sum_{g \in \{\text{bongard},\, \text{data},\, \text{tooluse}\}} A_g.
$$

Every test has three runs, so tests within a category carry equal weight, and each category counts for a third of $A$ whatever its number of tests.

**Why average by category.** Bongard has ten tests and the other categories five each. A plain mean over all runs would give Bongard half the weight of $A$, so the headline would mostly reflect visual puzzles rather than the mix of jobs the suite is built around. Averaging by category ties each category's weight to a decision about what matters, not to how many tests it happens to hold, so adding tests to one category in a later version sharpens that category without tilting the overall score. The cost is that a Bongard test counts for half as much as a data or tool-use test. We accept that: Bongard has more tests because each problem carries only four labels and a judged rule, and ten problems give that category a steadier estimate.

## How cost and speed are measured

All models are called through OpenRouter, through the same "Subject Model" node and the same workflow around it, so differences come from the model and its provider rather than from the harness.

### Cost

For a run with $t_{\text{in}}$ input tokens and $t_{\text{out}}$ output tokens (reasoning tokens count as output, because providers bill them that way), at per-token prices $\pi_{\text{in}}$ and $\pi_{\text{out}}$:

$$
c_r = t_{\text{in}}\,\pi_{\text{in}} + t_{\text{out}}\,\pi_{\text{out}}.
$$

A model's cost per task $\bar{c}$ is weighted by category, like accuracy: take the mean cost per run within each category $g$, then the mean of the three category figures:

$$
\bar{c}_g = \frac{1}{|R_g|} \sum_{r \in R_g} c_r, \qquad \bar{c} = \frac{1}{3} \sum_{g} \bar{c}_g.
$$ Prices default to the provider's listed price and are kept as editable variables.

**Why editable prices.** Prices change after launch, and many teams pay negotiated rates. Keeping price separate from token counts lets anyone re-price a model without rerunning it. **Why the mean.** Cost adds up: what a team pays over a thousand runs is the mean times a thousand, so an expensive outlier run is a real cost and should count.

### Speed

For a run, $\tau_r$ is the sum of the execution times of every model call in the task, measured on the Subject Model node. Time spent in tools is excluded. A model's speed figure $\tilde{\tau}$ is also weighted by category: take the median run time within each category, then the mean of the three medians:

$$
\tilde{\tau}_g = \operatorname{median}_{r \in R_g} \tau_r, \qquad \tilde{\tau} = \frac{1}{3} \sum_{g} \tilde{\tau}_g.
$$

**Why weight cost and speed by category.** Accuracy, cost and speed should describe the same mix of work. Bongard has twice as many tests as the other categories, and its runs carry images, so a plain mean or median over all runs would let Bongard set half of the cost and speed figures. Weighting each category by a third keeps all three pillars on the same basis. The median is taken within a category, where runs are alike, so a slow outlier is still damped. A median across categories would instead pick out whichever category sits in the middle.

**Why model time only.** Fake tools return instantly and real ones vary by service, so including tool time would measure our tools rather than the model. **Why the median.** One slow response from a congested provider can triple a mean. The median reports the typical wait a workflow sees. Artificial Analysis makes the same call, taking medians per measurement run [@aaPerformanceMethodology]. **Why not time to first token or tokens per second.** A workflow waits for the whole answer before its next node runs, so end-to-end model time is the number that affects it.

## The headline score

### Definitions

Let $\mathrm{clamp}(x) = \min(1, \max(0, x))$. The cost score $C$ and speed score $S$ map cost and time onto 0 to 1 on a log scale between fixed anchors:

$$
C = \mathrm{clamp}\!\left(1 - \frac{\ln(\bar{c} / c_{\min})}{\ln(c_{\max} / c_{\min})}\right), \qquad c_{\min} = 0.0001 \text{ USD}, \quad c_{\max} = 1 \text{ USD},
$$

$$
S = \mathrm{clamp}\!\left(1 - \frac{\ln(\tilde{\tau} / \tau_{\min})}{\ln(\tau_{\max} / \tau_{\min})}\right), \qquad \tau_{\min} = 0.5 \text{ s}, \quad \tau_{\max} = 120 \text{ s}.
$$

Efficiency $E$ is their mean, and the Benchm8 score $B$ scales accuracy by an efficiency multiplier with weight $w$:

$$
E = \frac{C + S}{2}, \qquad B = 100 \cdot A \cdot \bigl(1 - w + wE\bigr), \qquad w = 0.3.
$$

### Why fixed anchors

The common alternative normalises each model against the cheapest and most expensive model in the table (min-max scaling), or ranks models against each other, as Elo-style arenas do. Both make a model's score depend on which other models are in the table. Add a cheaper model and every other cost score drops. With fixed anchors, $C$ and $S$ depend only on the model's own cost and time, so a score from March still means the same in June, and adding a model on release day leaves every other score unchanged.

**Why these anchor values.** $c_{\min} = 0.0001$ USD per task is about a thousand tokens at 0.10 USD per million tokens, the price of the cheapest current models, and near the floor of what any task in the suite can cost. $c_{\max} = 1$ USD per task means 1,000 USD per thousand runs, past what most teams would pay for one automated step. $\tau_{\min} = 0.5$ s is close to the floor set by a network round trip and a short answer. $\tau_{\max} = 120$ s is past the point where a workflow behind a webhook or chat would time out or lose its user. Models beyond the anchors are clamped: a model cheaper than $c_{\min}$ gets no extra credit, which is fine because the difference no longer matters to anyone choosing a model. The anchors will need revisiting if prices fall far enough that most models sit at the floor. Changing them means a new suite version.

### Why log scales

Model prices span about four orders of magnitude. On a linear scale, every model under a few cents per task would bunch at the top and only the expensive models would be told apart. On a log scale, each tenfold change moves the score by the same amount wherever it happens: going from 0.10 to 0.01 USD per task counts as much as going from 0.001 to 0.0001 USD. That matches how teams compare prices, in multiples rather than in cents.

The anchors also set an exchange rate. The cost range spans four decades, so a tenfold price cut raises $C$ by $1/4$, $E$ by $1/8$ and the multiplier by $w/8 \approx 0.04$. The speed range spans $\log_{10} 240 \approx 2.4$ decades, so a tenfold speed-up raises the multiplier by about $0.06$. For a model at 80% accuracy, a tenfold price cut is worth about 3 Benchm8 points, the same as about 4 points of accuracy. A side effect is that a decade of speed is worth about 1.7 times a decade of cost. We think that is defensible, since latency limits are harder than budgets, but it falls out of the anchors rather than from a deliberate weighting.

### Why a multiplier rather than a weighted sum

A weighted sum such as $0.7A + 0.3E$ gives a free, instant model 30 points for answering every question wrong. Multiplying makes accuracy a precondition: $B = 0$ when $A = 0$, whatever the cost. Efficiency then scales the score between 70% and 100% of accuracy. We also considered cost per correct answer, $\bar{c}/A$. It has no place for speed, and it becomes unbounded as accuracy approaches zero, so one bad model can distort a chart.

### Why w = 0.3

The weight $w$ decides how much accuracy a cheap, fast model can give up and still tie an accurate, slow, expensive one. A model with perfect efficiency ($E = 1$) scores $100A'$, so it ties a model with accuracy $A$ and efficiency $E$ when

$$
A' = A\,(1 - w + wE).
$$

Take $A = 0.95$ and $E = 0.1$:

| Efficiency weight $w$ | Score of the 95% model | Accuracy a perfect-efficiency model needs to tie |
|---|---|---|
| 0.2 | 77.9 | 77.9% |
| **0.3** | **69.4** | **69.4%** |
| 0.4 | 60.8 | 60.8% |
| 0.5 | 52.3 | 52.3% |

At $w = 0.3$, a cheap, fast model needs about 70% accuracy to tie. That fits business automation: a model that gets three tasks in ten wrong already needs a person checking its work, and the review time eats into its savings. At $w = 0.5$, a model that gets nearly half its tasks wrong would tie a 95% model, and few teams would trust it with invoices or customer email. At $w = 0.2$, efficiency barely registers and the score is close to an accuracy-only ranking.

There is a case for a higher weight in high-volume, low-stakes workflows, such as tagging inbound messages, where a wrong answer costs little. The weight is a published parameter, and all inputs are stored, so anyone can recompute $B$ with a different $w$. The default stays at 0.3 because the headline should suit the typical business process, where errors cost more than tokens.

### Worked examples

Four hypothetical models, with $w = 0.3$:

| Model | $A$ | Cost per task | Median model time | $C$ | $S$ | $E$ | $B$ | $B$ at $w = 0.5$ |
|---|---|---|---|---|---|---|---|---|
| A | 70% | 0.0003 USD | 1.2 s | 0.88 | 0.84 | 0.86 | 67.1 | 65.1 |
| B | 82% | 0.002 USD | 4 s | 0.67 | 0.62 | 0.65 | 73.3 | 67.6 |
| C | 91% | 0.03 USD | 18 s | 0.38 | 0.35 | 0.36 | 73.6 | 62.0 |
| D | 95% | 0.40 USD | 90 s | 0.10 | 0.05 | 0.08 | 68.7 | 51.1 |

B and C finish within half a point of each other. C is nine points more accurate, and B makes up the gap by being 15 times cheaper and four to five times faster. D is the most accurate model and scores below both, because at 40 cents and a minute and a half per task its efficiency is close to zero. A is the cheapest and fastest, and its accuracy holds it back. At $w = 0.5$ the order changes: B leads and A moves above C. That shows how much the headline depends on $w$, and why we publish the pillars next to it. Anyone choosing a model for a specific workflow should read accuracy, cost, speed and the per-category results, not just the headline.

## How Benchm8 relates to existing benchmarks

Benchm8 isn't the first benchmark of business tasks or of tool use, and it draws on several of the projects below. The table summarises what each measures and what it leaves open for an n8n customer.

| Benchmark or tool | What it measures | How it scores | What it doesn't answer for an n8n customer |
|---|---|---|---|
| Zapier AutomationBench [@shepard2026automationbench; @zapierAutomationBenchRepo] | Agents completing multi-app business workflows in a simulated company with 47 SaaS tools, across sales, marketing, operations, support, finance and HR | Deterministic checks on the final state of the simulated apps, with no LLM judge. A task counts only if every assertion passes. The official leaderboard uses a private held-out set. Version 1.5 runs each task five times and scores tasks solved on all five [@zapier2026automationbench15] | Runs in Zapier's own harness rather than n8n's nodes. Doesn't fold cost or speed into the score. Strict scoring says whether a model can run unattended, not how close it came |
| AutomationBench-AA [@aaAutomationBenchAA] | Artificial Analysis's independent run of AutomationBench on Zapier's private held-out set (v1.0.6) | Partial credit for objectives met, zero for any guardrail violation. Part of the Intelligence Index at 5% weight [@aaIntelligenceMethodology] | Same workflows as above, so same harness gap. Cost and speed are reported separately rather than combined with accuracy |
| Artificial Analysis Intelligence Index [@aaIntelligenceMethodology] | General capability across knowledge work, coding, science and general knowledge (v5.0.2: nine evaluations, 25% per category) | Weighted average of pass@1 scores, with repeats for some evaluations. Separately reports cost to run the index, output speed, time to first token and end-to-end time [@aaPerformanceMethodology] | Mostly not business automation. Accuracy, cost and speed are shown side by side rather than combined, so the trade-off is left to the reader |
| Berkeley Function Calling Leaderboard, BFCL v4 [@patil2025bfcl] | Whether a model calls functions correctly, with v4 adding web search, memory and format sensitivity | Matches calls against a fixed answer key, largely by abstract syntax tree comparison | Tests the call, not the business outcome of a multi-step task. Epoch AI rated it "flawed" after finding defects in 24 of 50 sampled tasks [@epoch2026bfclreview] |
| $\tau$-bench, Sierra [@yao2024taubench] | Agents serving a simulated user with domain tools and policy rules (retail and airline in the original) | Final database state compared with the goal state. pass$^k$ measures the chance all $k$ trials succeed | Customer-service conversations rather than back-office automation. No cost or speed |
| LMArena, formerly Chatbot Arena [@chiang2024chatbotarena] | Which answer people prefer in blind pairwise comparisons | Bradley-Terry model fitted to votes, shown on an Elo-like scale | Preference rather than correctness. Scores are relative, so they move as models are added |
| HELM, Stanford CRFM [@liang2023helm] | Many scenarios measured on several metrics, including accuracy, calibration, robustness and efficiency | Standardised prompts per scenario, reported per metric | Broad academic coverage rather than workflow tasks. No single trade-off score |
| lm-evaluation-harness, EleutherAI [@biderman2024lessons; @eleutherHarnessRepo] | A framework for running hundreds of academic benchmarks, and the backend of Hugging Face's Open LLM Leaderboard | Whatever each task defines, mostly exact match or log-likelihood | A tool, not a benchmark of business work |
| Inspect, UK AI Security Institute [@aisiInspect] | A framework for writing evaluations, including agentic and tool-use tasks, with model-graded scorers | Defined per evaluation | A tool, not a benchmark. Benchm8 could be written in Inspect, but it wouldn't run on n8n's nodes |
| promptfoo [@promptfooAssertions] | A framework for testing prompts and applications, with deterministic assertions and model-graded rubrics | Assertions per test case, including `llm-rubric` | A tool for testing your own prompts. It doesn't publish model comparisons |

### What is distinct about Benchm8

- **It runs inside n8n.** Every test is an n8n workflow using the same model node, AI Agent node, tool calling and data handling customers use. A failure in Benchm8 is a failure a customer would hit.
- **It combines three pillars with fixed anchors.** Accuracy, cost and speed are reported separately and combined into one score whose cost and speed parts depend only on the model's own numbers. Adding a model doesn't move anyone else's score, unlike min-max scaling or arena ratings.
- **It scores business cases strictly, with a capped judge.** Each case counts only if every check passes, points add across cases, deterministic checks carry at least 70% of every test, a cross-vendor panel scores the rest against a reference, and no judge scores its own vendor.
- **It is framed around the customer's processes.** Each category maps to a job an AI step does in a workflow, and the headline is weighted for business processes, where a wrong answer usually costs more than the tokens.

Benchm8 and AutomationBench answer different questions. AutomationBench asks whether an agent can finish a whole cross-app workflow without a mistake. Benchm8 asks how much a model improves the AI steps inside the workflows people already run, per dollar and per second.

## Versioning

Tests live as workflows in n8n, which makes them easy to build, run and inspect. It also makes them easy to change, so every score needs to record which version of each test produced it.

A freeze command snapshots every test workflow into a git repository and records a fingerprint for each, a hash of the test's content. The set of frozen tests is a suite version, such as v1.0. Every run records the fingerprint of the test it ran, so a run against a test edited after the freeze is visible as such.

Scores compare only within one suite version. A model scored on v1.0 and another scored on v1.1 don't share a table. When the suite changes, models are rerun on the new version.

**Why freeze from n8n to git rather than author in git.** n8n is where tests are built and debugged, and making authors edit exported JSON in git would slow test writing and invite mismatches between what runs and what is stored. Freezing gives git's history and review without moving authoring out of n8n. **Why fingerprints.** A version label alone relies on people remembering to bump it. A content hash on every run catches silent edits. **Why not compare across versions.** Even a small change to one test's wording or checks can move scores by a few points, and treating such scores as comparable would make version-to-version noise look like model progress. The alternative, keeping the suite fixed forever, would let it go stale and leak into training data.

## Limits of v1

Version 1 is small and early. Read its results with these limits in mind:

- Only cheap models run in v1, to keep costs down while the method settles. Frontier models come later.
- Twenty tests across three categories cover a slice of what people automate. One test can swing a category score, and categories such as document extraction, long-context work and multi-agent handoffs aren't covered yet.
- Bongard is image-only in v1, with ten generated problems of one style (LOGO line drawings). Results may not carry over to photos or documents.
- Synthetic records avoid memorisation and privacy problems, but they are cleaner and more regular than real business data, so absolute accuracy is probably higher than in production.
- OpenRouter sends each call to one of several providers hosting the model, and providers differ in speed and occasionally in quantisation. A model's speed score partly reflects which provider served it on the day. Recording the serving provider per run, or pinning providers, would reduce this.
- Judges can favour long answers or a style close to their own. Vendor exclusion, the 30% cap and reference answers reduce this without removing it.
- Models that don't accept temperature 0 run at the provider default and may vary more between runs.
- The suite is calibrated against today's models, so it will saturate as models improve and need harder tests in later versions.
- First-class n8n Agents aren't tested yet. v1 uses the AI Agent node.
- Three runs give a usable mean but a rough estimate of reliability. Strict pass$^k$-style figures need more runs.

## Adding a new model on release day

When a lab releases a model:

1. Find its ID in the OpenRouter model list.
2. Check its listed input and output prices and add them as price variables. Override them if your rate differs.
3. Run the CLI against the current suite version with the new model ID. It runs all 20 tests three times, sends judged answers to the panel and computes the scores.
4. Publish. The results table gains a row, and because the anchors are fixed, no other model's score moves.

A full run is 60 model tasks plus judge calls for the judged tests.
