function tokenizeNotation(text) {
  return (text ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function levenshtein(a, b) {
  const dp = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i += 1) dp[i][0] = i;
  for (let j = 0; j <= b.length; j += 1) dp[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost,
      );
    }
  }
  return dp[a.length][b.length];
}

export function evaluateRecognition(predicted, expected) {
  const predText = (predicted ?? "").trim();
  const expText = (expected ?? "").trim();
  const predTokens = tokenizeNotation(predText);
  const expTokens = tokenizeNotation(expText);
  const editDistance = levenshtein(predTokens, expTokens);
  const maxLen = Math.max(predTokens.length, expTokens.length, 1);
  const tokenAccuracy = ((maxLen - editDistance) / maxLen) * 100;
  return {
    predicted: predText,
    expected: expText,
    predictedTokenCount: predTokens.length,
    expectedTokenCount: expTokens.length,
    tokenEditDistance: editDistance,
    tokenAccuracyPercent: Number(tokenAccuracy.toFixed(2)),
  };
}

