// Fictional diary of a product designer in Raipur. IDs follow chronological order.
export const privateIds = [8, 19]
export const notes = [
 '06 Jan 2026 · Journal — Starting a booking app for local repair shops. I want to keep Fridays free for design.',
 '23 Jan 2026 · Research — Visited 5 shops in Raipur. Three owners still pencil appointments into a diary.',
 '11 Feb 2026 · Usability test — Only 3 of 8 mechanics booked a repeat visit without help. Most missed the tiny calendar icon.',
 '26 Feb 2026 · Calendar — 9 hours of meetings this week. Two mornings free to test a larger Book again button.',
 '06 Mar 2026 · Release log — Pilot went live in 12 shops. Six reported duplicate bookings after retrying on weak connections.',
 '13 Mar 2026 · Calendar — 17 meeting hours this week. Stayed past 9 pm on Tuesday, Wednesday and Friday.',
 '21 Mar 2026 · Journal — Drained. Another Saturday spent chasing duplicate slots instead of sketching the new flow.',
 '27 Mar 2026 · Personal — Paid ₹8,400 for Dad’s dental treatment. Took Monday off to go with him.',
 '09 Apr 2026 · Engineering — Added a retry safeguard. One duplicate reported across 12 pilot shops over the next two weeks.',
 '24 Apr 2026 · Research — 7 of 8 mechanics found Book again unaided. Different participants from February.',
 '08 May 2026 · Team retro — Started rotating support with Dev. Blocked Friday 9–12 for design.',
 '29 May 2026 · Journal — Kept three Friday blocks this month. First time in weeks I finished a prototype before lunch.',
 '12 Jun 2026 · Expense — ₹1,260 for bus fares and autos to visit four repair shops in Durg.',
 '26 Jun 2026 · Support log — 18 active shops. Answered 24 tickets this month, 11 about reminder settings.',
 '17 Jul 2026 · Release log — Shipped Hindi reminders and a send-time preview after shop owners asked for both.',
 '31 Jul 2026 · Support log — 21 active shops. 16 tickets this month, 4 about reminders.',
 '14 Aug 2026 · Calendar — Support partner on leave. Cancelled both Friday design sessions so far this month.',
 '28 Aug 2026 · Journal — Two late shifts this week. Felt worn out even though we shipped nothing new.',
 '04 Sep 2026 · Personal — Interviewed quietly for a role in Pune. I am not ready to tell the team.',
 '18 Sep 2026 · Team retro — Trained a second backup. Kept Friday morning clear during a release for the first time.',
 '09 Oct 2026 · Expense — ₹2,100 for a Raipur workshop room and ₹650 for printouts. Nine shop owners attended.',
 '30 Oct 2026 · Research — Four owners asked for shared calendars. We have only spoken to owners who still use the app.',
 '20 Nov 2026 · Release log — Shared calendar beta opened at six shops. One late shift, no cancelled Friday sessions this month.',
 '27 Nov 2026 · Journal — I enjoyed this launch. Having someone else on support made it easier to switch off.',
 '04 Dec 2026 · Dashboard — 29 active shops. We still have no exit interviews from shops that stopped using the app.',
 '16 Dec 2026 · Retro — Agreed to call three former users in January before committing to another feature.'
]
const item=(title,body,ids,kind,month)=>({kind,title,body,ids,support:ids.length>1?'strong':'limited',...(month?{month}:{})})
export const example={
 review:[
 item('March and August took the most out of you','March brought three late evenings in one week and a Saturday fixing bookings. In August, two late shifts coincided with missing support cover. These are the clearest accounts of fatigue, but the diary does not cover every week.',[6,7,17,18],'pattern'),
 item('Reminder questions fell after July’s update','Reminder tickets fell from 11 of 24 in June to 4 of 16 in July, even as active shops rose from 18 to 21. The timing fits the Hindi reminder update. Two months cannot prove it caused the drop.',[14,15,16],'turning point','2026-07'),
 item('Whose feedback is missing?','The shared calendar request came from current users. Without exit interviews, it is hard to tell whether that feature would bring former users back.',[22,25,26],'blind spot')],
 ask:[item('Support coverage is worth testing','August was exhausting without a launch. In November you shipped a beta with only one late shift and enjoyed the release. Track coverage and late shifts together before deciding to release less often.',[17,18,20,23,24],'answer')],
 plan:[item('Protect three Fridays a month','Assign a backup every Thursday for the next quarter. Count uninterrupted Friday mornings. On 31 March, revise the rotation if you kept fewer than nine.',[11,12,17,20],'experiment'),item('Listen to three former users','Schedule one exit interview each week in January. By 31 January, document three reasons for leaving. If fewer than two people respond, try a short text survey.',[22,25,26],'experiment')],
 story:[item('A diary on the counter','I started the year watching repair shop owners pencil appointments into diaries. In February only three of eight mechanics could book a repeat visit unaided. By April, seven of eight people in a new test could do it.',[2,3,10],'story'),item('Making space for better work','I learned how easily support calls could swallow a Friday. We trained a second backup in September. In November we launched a shared calendar beta without losing a single Friday session.',[17,20,23],'story'),item('The next conversation','We ended the year with 29 active shops. In January I want to hear from three people we rarely hear from anymore — the ones who left.',[25,26],'story')]
}
