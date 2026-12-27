/** Portable inference for the frozen synthetic joint-pattern detector.
 * No truth labels or future samples enter this function. Missing channels abstain.
 */
export interface JointModel {
  schema: 'orebridge.joint-runtime/v1';
  provenance: string;
  center: number[]; scale: number[]; nominal: number[]; conservation: number[][]; warmup: number;
  forest: ({baseline: number; trees: number[][][]} | null)[];
  state: {prior: number[][]; transitions: number[][][]; emissions: number[][][]; conditional: number[][][][]};
  mixture: {patterns: number[][]; weights: number[]; prior: number[]};
  coefficients: number[]; intercept: number; threshold: number;
}
const boundaries = [.01,.03,.07,.15,.3,.5,.7,.85,.93,.97,.99];
const clip = (p: number) => Math.max(1e-6, Math.min(1-1e-6, p));
const logit = (p: number) => Math.log(clip(p)) - Math.log1p(-clip(p));
const sigmoid = (x: number) => x >= 0 ? 1/(1+Math.exp(-x)) : Math.exp(x)/(1+Math.exp(x));
function logsum(xs: number[]) {
  const m = Math.max(...xs);
  return m + Math.log(xs.reduce((s,x) => s + Math.exp(x-m), 0));
}
function bin(p: number) {
  const i = boundaries.findIndex(b => p <= b);
  return i < 0 ? boundaries.length : i;
}

export function scoreJoint(model: JointModel, observed: (number|null)[][], valid: boolean[][]) {
  const n = observed.length, c = model.center.length;
  if (model.schema !== 'orebridge.joint-runtime/v1' || c !== 16 || valid.length !== n ||
      observed.some((r,t) => r.length !== c || valid[t].length !== c ||
        r.some((v,j) => valid[t][j] && (v === null || !Number.isFinite(v))))) {
    throw new Error('Invalid joint detector input');
  }
  const z: number[][] = [], p: number[][] = [], scores: (number|null)[][] = [];
  const posterior = model.state.prior.map(r => [...r]);
  const previousBin = Array(c).fill(0) as number[];
  const previousValid = Array(c).fill(false) as boolean[];
  for (let t=0; t<n; t++) {
    const level = observed[t].map((v,j) => ((valid[t][j] ? v! : model.center[j])-model.center[j])/model.scale[j]);
    z.push(level);
    const lag = (d: number) => level.map((v,j) => t >= d && valid[t][j] && valid[t-d][j] ? v-z[t-d][j] : 0);
    const x = [...level, ...lag(1), ...lag(4),
      ...model.conservation.map(row => row.reduce((s,a,j) => s+a*level[j], 0)), ...valid[t].map(Number)];
    const probs = model.forest.map(f => {
      if (!f) return 0;
      let sum = f.baseline;
      for (const tree of f.trees) {
        let i = 0;
        while (tree[i].length !== 1) {
          const [feature,threshold,left,right] = tree[i];
          i = x[feature] <= threshold ? left : right;
        }
        sum += tree[i][0];
      }
      return sigmoid(sum);
    });
    p.push(probs);
    const admitted = valid[t].map((v,j) => v && !!model.forest[j] && t >= model.warmup);
    const conditional = Array(c).fill(.5) as number[];
    for (let j=0;j<c;j++) {
      if (!admitted[j]) { previousValid[j] = false; continue; }
      const b = bin(probs[j]);
      const next = [0,1].map(state => {
        const pred = previousValid[j] ?
          posterior[j][0]*model.state.transitions[j][0][state] + posterior[j][1]*model.state.transitions[j][1][state] :
          model.state.prior[j][state];
        const emission = previousValid[j] ?
          model.state.conditional[j][state][previousBin[j]][b] : model.state.emissions[j][state][b];
        return pred*emission;
      });
      const total = next[0]+next[1];
      posterior[j] = next.map(v => v/total);
      conditional[j] = posterior[j][1];
      previousBin[j] = b;
      previousValid[j] = true;
    }
    const prior = model.mixture.prior;
    const lr = prior.map((q,j) => admitted[j] ? .5*(logit(conditional[j])-logit(q)) : 0);
    const jointLogs = model.mixture.patterns.map((pattern,k) =>
      Math.log(.9*model.mixture.weights[k]) + pattern.reduce((s,v,j) => s+v*lr[j],0));
    const independent = Math.log(.1) + prior.reduce((s,q,j) => s+logsum([Math.log1p(-q),Math.log(q)+lr[j]]),0);
    const normalizer = logsum([...jointLogs, independent]);
    const jointWeights = jointLogs.map(v => Math.exp(v-normalizer));
    const individualWeight = Math.exp(independent-normalizer);
    scores.push(admitted.map((ok,j) => {
      if (!ok) return null;
      const marginal = model.mixture.patterns.reduce((s,pattern,k) => s+jointWeights[k]*pattern[j],0)
        + individualWeight*sigmoid(logit(prior[j])+lr[j]);
      const a = logit(conditional[j]), b = logit(Math.max(0,Math.min(1,marginal)));
      const f = [a,b,b-a,a*b];
      const value = model.intercept + f.reduce((s,v,k) => s+v*model.coefficients[k],0) + model.coefficients[4+j];
      return sigmoid(value);
    }));
  }
  return {scores, probabilities: p};
}
