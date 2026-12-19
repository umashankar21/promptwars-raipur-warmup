export const notes=[
 'Jan 15 — Protected Friday mornings. Finished our first prototype.',
 'Mar 04 — Three launches in one week. Felt exhausted.',
 'Mar 19 — Four late nights fixing launch bugs. Drained again.',
 'May 12 — Started rotating support. First uninterrupted Friday in weeks.',
 'Sep 08 — Paired with a teammate on support. Finished the release before lunch.',
 'Nov 21 — Took time off for a family matter.'
]
const item=(title,body,ids)=>({title,body,ids,support:ids.length>1?'strong':'limited'})
export const example={
 review:[
 item('March took the most out of you','Both March notes describe fatigue during a burst of launches and late fixes. This is the clearest signal in the journal, though six entries cannot rank every month.',[2,3]),
 item('Support became shared work','A May rotation coincided with uninterrupted time. September brought another shared shift and an early finish. The link is promising, but the workload may also have changed.',[4,5]),
 item('The missing middle','There are no June–August notes between these entries. Check the support calendar before calling the improvement permanent.',[4,5])],
 ask:[item('A different reading of March','Late bug fixes may explain the fatigue better than launch count. Compare hours after work across releases before assuming fewer launches would help.',[2,3])],
 plan:[item('Protect one Friday each month','Block two hours on the first Friday. Track finished prototypes and review on March 31. If two blocks get interrupted, arrange named coverage.',[1,4]),item('Test paired support','Rotate a partner on the next three releases. Count late nights after each. In April, adjust staffing if any release needs more than one late night.',[3,5])],
 story:[item('Finding room to finish','I began the year with a prototype and a protected Friday morning. March brought three launches in one week and some long nights.',[1,2,3]),item('A shared rhythm','In May we started rotating support. By September I was pairing with a teammate, and one release was done before lunch. That is a rhythm I want to try again.',[4,5])]
}