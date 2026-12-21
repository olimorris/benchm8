# Benchm8

Benchm8 compares how well language models handle work in n8n and what their tokens cost. These are the terms used to describe the benchmark and its results.

## Language

### What we measure

**Subject model**:
The model being evaluated. A **judge** evaluates an answer instead of producing the answer under test.

**Test**:
One task given to a **subject model**, with instructions, inputs and criteria for grading the answer. Payout reconciliation is one test, even though it covers many orders.

**Run**:
One attempt by one **subject model** at one **test**. Eleven models attempting Payout reconciliation three times each produce 33 runs of the same test.
_Avoid_: Slot, model call

**Business case**:
One unit of work a person could accept or send back for correction. In Payout reconciliation, the list of orders missing a payment is one business case, not one per order.

**Category**:
A group of **tests** that measure a kind of work: data analysis, tool use or Bongard problems.

**Suite**:
The set of **tests** used for a benchmark comparison. A frozen suite fixes the inputs, instructions and grading criteria so models face the same tasks.

**Pilot**:
A trial of the benchmark used to check the tasks and how they are graded. The original 990 accepted **runs** are pilot results, separate from the results of the revised v1 **suite**.

### How we grade answers

**Check**:
A yes-or-no comparison of part of an answer with an expected result. A data or tool-use **business case** passes only if all its checks pass.

**Judge**:
A model that grades an open-ended answer against a **rubric** and a **reference answer**. A judge does not grade a **subject model** from its own vendor.

**Rubric**:
The criteria a **judge** uses to award points, such as whether the figures in a finance summary are accurate.

**Reference answer**:
The facts or example solution a **judge** uses to assess an answer. Other answers can be valid, including a correctly calculated amount that the reference omits.

**Accuracy**:
The credit earned for **business cases**, including any share awarded by **judges**. Overall accuracy gives each **category** equal weight and excludes token cost.

**Benchm8 score**:
The headline score combining accuracy and token cost per **business case**. Errors in data analysis and tool use carry five times the weight of errors on Bongard problems.
_Avoid_: Accuracy percentage

### Bongard problems

**Bongard problem**:
A puzzle in which six examples on each side illustrate a hidden rule. The **subject model** classifies four new examples and explains the rule.

**Query**:
One new example to classify. Its label is the side it belongs to: left or right.

**Text twin**:
The same **Bongard problem** presented as drawing instructions instead of images. The two versions share the rule, the **queries** and their order, but count as separate **tests**.

**Label accuracy**:
The share of **queries** classified correctly, before any adjustment for guessing or credit for the explanation.

**Rule score**:
How well the explanation identifies the hidden rule. The **pilot** averaged the judges’ points. In the Sol trial, the rule score multiplies the credit for classifying **queries**: full credit for a correct or equivalent explanation, half for a partial one and none for a missing or unanimously incorrect one. Disagreements and plausible alternative rules need review.

**Representation gap**:
Visual **accuracy** minus **text twin** accuracy, in percentage points. A visual result of 80% and a text result of 90% give a gap of −10 points; the difference alone cannot tell us why the model did worse on images.
_Avoid_: Perception gap

**Business Bongard**:
A separate experiment in which the **subject model** infers a hidden business policy from labelled examples, such as invoices approved or sent for review. It does not contribute to the **Benchm8 score**.
