'use strict';

function explain(decisions) {
  const numbers = new Map();
  return decisions.map((event, index) => {
    numbers.set(event.id, index + 1);
    const refs = event.parents.map(key => '#' + numbers.get(key));
    return [
      '#' + (index + 1) + ' ' + event.agent + ': ' + event.choice,
      '  Why: ' + event.reason,
      refs.length && '  Based on: ' + refs.join(', '),
      event.confidence !== undefined && '  Confidence: ' + event.confidence,
      ...event.evidence.map(item => '  Evidence: ' + item),
      ...event.alternatives.map(item => '  Alternative: ' + item)
    ].filter(Boolean).join('\n');
  }).join('\n');
}

module.exports = explain;
