// Placement test: 3 questions per zone 0..6; zone 7 is never unlocked by placement.
export function placementPlan() {
  const plan = [];
  for (let z = 0; z <= 6; z++) plan.push(z, z, z);
  return plan;
}

// answers: {zone, correct}[]. A zone passes with >=2 of 3 correct; result = highest zone below the first failure.
export function placementResult(answers) {
  for (let z = 0; z <= 6; z++) {
    const right = answers.filter(a => a.zone === z && a.correct).length;
    if (right < 2) return Math.max(0, z - 1);
  }
  return 6;
}
