import {el} from '../shared/dom.js';

// Editorial follow-ups to the 22 December archive. Figures are aggregates.
// Each row has its own denominator. Counts alone share a zero-based axis.
/** @typedef {[label:string,count:number,total?:number]} Row */
/** @typedef {[label:string,caption:string,rows:Row[],reading:string]} Comparison */
/** @typedef {{id:string,name:string,title:string,lead:string,comparisons:Comparison[],context:string[],sources:[string,string][]}} Check */
const ace='https://animalcharityevaluators.org/wp-content/uploads/';
const ipa='https://poverty-action.org/sites/default/files/';
const gov='https://cdn.governance.ai/GovAI_Annual_Report_';
const cea='https://www.centreforeffectivealtruism.org/blog/';
const gov24=gov+'2024.pdf#page=17',gov25=gov+'2025.pdf#page=18';
const grant=cea+'announcing-grant-from-the-open-philanthropy-project';
const split='https://blog.givewell.org/2017/06/12/separating-givewell-open-philanthropy-project/';
const sponsor=cea+'some-organisational-changes-at-the-centre-for-effective-altruism';
const giving='https://coefficientgiving.org/governance/';
const good='https://goodventures.org/governance/';

/** @type {Check[]} */
export const checks=[
  {
    id:'careers',name:'Animal welfare',title:'Do animal welfare jobs lead to AI jobs?',
    lead:'We could verify two histories in that order. One led to student research a decade later. The other led to operations after intervening work. How often people take this route remains open.',
    comparisons:[
      ['Overlap','People with an AI affiliation among those in animal welfare',[
        ['All roles',18,379],['Staff or leadership',3,204],['Work, broader tags',13,289]
      ],'The first two rows use primary cause. The last allows secondary tags and drops organizations tagged for both fields. Nine of the ten additions depend on Rethink Priorities as their only animal organization.'],
      ['Follow-up','What we found in the next three calendar years',[
        ['Distinct AI employer',2,65],['AI role at mixed employer',1,65],['Same AI program',1,65],['Project or output only',6,65],['Ambiguous',3,65],['No qualifying evidence',52,65]
      ],'We selected 65 people by a 2017–22 starting role in one of four fields, before looking for later AI work. Of 24 animal welfare starters, one contributed to a project. We verified no new AI appointment in that group.'],
      ['Who entered?','Lifetime AI overlaps captured by the starting-role sample',[
        ['Animal welfare',0,3],['Health & development',0,14],['Global risks',6,53]
      ],'The follow-up missed all three animal welfare histories with AI work records. Of 204 people with animal welfare work, 155 had no explicit start in that field. Extending the search to seven years for eight early starters found no further qualifying AI work.'],
      ['One employer','Rethink Priorities hires outside its AI department',[
        ['Later AI role or project post',6,27],['Additional internal AI work',3,27]
      ],'Of 31 named permanent hires in 2022, four started in AI. We followed the other 27 through 2023–25. Four of the six later posts involved teams with ties to the original employer.']
    ],
    context:[
      'The Paths chart compares first recorded years. It can order one of the three work histories. Reviewing dated professional sources established a second. The remaining appointment and its timing are uncertain.',
      'Work requires staff or leadership evidence beyond search indexes on both sides. The follow-up starts with 24 animal welfare, 23 health, 12 global risk and six reasoning or forecasting entrants. Only the latter two fields had a verified role at a distinct AI employer, one each. The samples can overlap. Missing evidence is common.'
    ],
    sources:[['Hiring list', 'https://rethinkpriorities.org/2022-new-staff/'],['Research programs','https://forum.effectivealtruism.org/posts/xbqiYyj6kdmraEqoX/rethink-priorities-2023-summary-2024-strategy-and-funding'],['AI and health','https://rethinkpriorities.org/research-area/ai-for-health/'],['GovAI annual report',gov25]]
  },
  {
    id:'risk',name:'Global risks',title:'Which came first, global risks or AI?',
    lead:'53 of 173 people with global risk work records also appear in AI. Dated professional accounts fill some gaps in the archive. The direction depends on the dates we require.',
    comparisons:[
      ['First record','Earliest years on file',[['Risks earlier',16],['AI earlier',5],['Missing date',32]],
        'The archive orders only 21 of 53 histories. A first observation can be years after someone started.'],
      ['Source review','Order of the two roles after reviewing professional accounts',[['Risks earlier',20],['AI earlier',13],['Order withheld',20]],
        'Of the 32 histories missing dates, we recovered 11 risks-first and 10 AI-first cases. Nine of the 20 withheld histories involved a host or continuation of the same program.'],
      ['Dated starts','Two distinct, orderable starts in different programs',[['Risks earlier',4],['AI earlier',5],['Insufficient or excluded',44]],
        'Only nine histories pass this stricter test. Two starts can still overlap.'],
      ['Dated gap','One role demonstrably ended before the other began',[['Risks earlier',3],['AI earlier',2],['Insufficient or excluded',48]],
        'A dated resignation can establish a gap without a precise first start. These two date tests need different evidence.']
    ],
    context:[
      'We required staff or leadership evidence beyond a search index at organizations in each primary field. Reviewers checked titles, assignments and dates at their stated precision. The order concerns the selected roles, which may come after earlier work in either field.',
      'In 36 histories the global risk role itself included evidence of AI work, including grants or operations. Three covered other subjects and 14 were unclear. A new institutional home can leave the work itself unchanged.'
    ],
    sources:[['Embedded staff','https://www.existence.org/team'],['GovAI relaunch','https://www.governance.ai/post/the-centre-for-the-governance-of-ai-has-relaunched']]
  },
  {
    id:'starts',name:'Hiring',title:'Did hiring at AI organizations accelerate?',
    lead:'Recorded AI starts rose from 24 to 32 across two three-year periods. Restricting the comparison to employers represented in both periods reduces the difference to one start.',
    comparisons:[
      ['All employers','AI starts as a share of all recorded starts',[['2020–22',24,136],['2023–25',32,163]],
        'The number of AI organizations with starts rose from ten to seventeen. The 24 and 32 starts represent 24 and 30 people.'],
      ['Same employers','AI share at 22 employers with starts in both periods',[['2020–22',18,119],['2023–25',19,144]],
        'Seven of these employers were classified under AI. This rule excludes new employers alongside those with patchy records.'],
      ['Omit largest contributor','AI share without Coefficient Giving',[['2020–22',24,106],['2023–25',32,85]],
        'Removing a single multi-issue funder changes the denominator substantially. Its primary category is cause prioritization.']
    ],
    context:[
      'A start is the earliest explicit staff or leadership start for one person at one organization, with no earlier work marker there. We excluded index-only evidence. Starts can include founding roles and promotions. These shares cannot measure the probability of switching fields.',
      'At least one employer did expand. GovAI reported 30 full-time staff at the end of 2024 and 40 at the end of 2025, including visitors. Earlier reports use different staff definitions.'
    ],
    sources:[['GovAI 2024',gov24],['GovAI 2025',gov25]]
  },
  {
    id:'rosters',name:'Coverage',title:'Who is missing from the map?',
    lead:'At six employers, 18 of 54 people on dated lists matched work records at that employer in any year. Just six had an explicit start. Leadership and other highly visible roles can be easier to find.',
    comparisons:[
      ['Six employers','Matched in any year, by dated roster',[
        ['Humane League · 2020',2,10],['Wild Animal Initiative · 2020',1,2],['Faunalytics · 2021',3,3],['Sinergia Animal · 2022',0,8],['Animal Advocacy Careers · 2022',6,6],['GovAI · 2024',6,25]
      ],'Requiring a different source URL path leaves 15 matches. At GovAI, five of eight core researchers matched, compared with one of the other 17 team members.'],
      ['Development','Innovations for Poverty Action leadership matched in any year',[
        ['November 2022',12,36],['September 2023',17,48],['September 2024',21,51]
      ],'These annual lists overlap. No regional or sector leaders matched in any of the three snapshots. This result concerns one development organization.'],
      ['Date precision','September 2024 IPA leadership list',[
        ['Recorded in any year',21,51],['Marker in 2024',2,51],['Explicit start in any year',1,51]
      ],'Nineteen of the 21 matched people have a 2026 marker. Having a record somewhere in the archive often tells us little about historical coverage.']
    ],
    context:[
      'The six lists cover different groups, including senior staff, contractors and visitors. They help detect missing histories. A single adjustment for missing people would require much more uniform sampling.',
      'The separate development check covers four staff leadership sections at Innovations for Poverty Action (IPA). Dates come from each roster, one year after the report title. The separate board list is excluded.'
    ],
    sources:[
      ['Humane League',ace+'2020/11/the-humane-league-reporting-of-leadership-strategy-culture.pdf#page=6'],
      ['Wild Animal Initiative',ace+'2020/11/wild-animal-initiative-reporting-of-leadership-strategy-culture.pdf#page=9'],
      ['Faunalytics',ace+'2021/11/faunalytics-reporting-of-programs-financials-leadership-and-culture-2021.pdf#page=11'],
      ['Sinergia Animal',ace+'2022/11/sinergia-animal-general-information-request.pdf#page=18'],
      ['Animal Advocacy Careers',ace+'2022/11/animal-advocacy-careers-general-information-request.pdf#page=12'],
      ['GovAI',gov+'2023.pdf#page=23'],['IPA 2022',ipa+'2023-01/IPA-2021-Annual-Report-Final-Web_0.pdf#page=8'],
      ['IPA 2023',ipa+'2023-09/IPA-2022-Annual-Report-Web-Updated.pdf#page=38'],['IPA 2024',ipa+'2025-07/2023-Annual-Report-Web.pdf#page=19']
    ]
  },
  {
    id:'recruitment',name:'Recruitment',title:'Can we tell when familiarity mattered?',
    lead:'In a 2023 executive search, the approving boards said their own experience working with the successful candidate mattered. The search committee also used blinded work tests. A shared-employer link alone reveals neither fact.',
    comparisons:[
      ['All destinations','Recorded starts remaining as each condition is added',[
        ['Explicit starts',441],['Earlier work elsewhere',65],['Someone already recorded at destination',48],['Shared prior organization',24],['Shared before either arrived',12],['Same prior year',6]
      ],'The 441 starts in 2010–25 involve 402 people. For just 48 starts we can see both earlier work elsewhere and a second person previously recorded at the destination.'],
      ['Omit Coefficient Giving','Same tests after removing one destination',[
        ['Explicit starts',321],['Earlier work elsewhere',45],['Someone already recorded at destination',29],['Shared prior organization',10],['Shared before either arrived',5],['Same prior year',2]
      ],'One destination accounts for 14 of the 24 starts with a common prior organization. Transfers between related institutions can produce this pattern.']
    ],
    context:[
      'The first shared-employer test requires both records there to predate the entrant’s new start year. The stricter test puts both before the other person’s first destination record too. Even among the six matches in a common prior year, we could establish no common day from those records.',
      'The Centre for Effective Altruism appointment documents prior experience influencing approval. In a separate program officer search, an application was well advanced before the referral arrived. To test for an advantage, we would need comparable unsuccessful applicants, recruitment channels and evaluation stages.'
    ],
    sources:[['Executive appointment',cea+'zach-robinson-will-be-ceas-next-ceo'],['Search committee','https://forum.effectivealtruism.org/posts/Bg6qxLGhsn7pQzHGX/progress-report-on-cea-s-search-for-a-new-ceo'],['Program officer search','https://blog.givewell.org/2015/09/03/the-process-of-hiring-our-first-cause-specific-program-officer/']]
  },
  {
    id:'funding',name:'Grants',title:'Did funding precede the personnel link?',
    lead:'Only three recipients had enough dates to order the grant and the first recorded link. For two of them, adding the historical parent reverses the order. One trustee explains both reversals.',
    comparisons:[
      ['Coverage','Open Philanthropy commitments tagged effective altruism',[
        ['Recipient labels',8],['Matched in full archive',6],['Orderable personnel link',3]
      ],'The independent table lists 17 commitments totaling $30,993,403 between February 2015 and October 2021, including renewals. Its coverage is incomplete.'],
      ['Recipient only','Earliest listed commitment versus first link',[
        ['Grant first',3,3],['Link first',0,3]
      ],'We used the later of a person’s two earliest dated work or board records, then the earliest such link for each pair. The record can come long after an appointment.'],
      ['Include parent','Earliest listed commitment versus first link with parent included',[
        ['Grant first',1,3],['Link first',2,3]
      ],'Shared trusteeship at a parent can predate support for a project. A parent’s entire staff cannot automatically be attributed to that project.']
    ],
    context:[
      'In 2017 the Centre for Effective Altruism disclosed that its grant investigator was also a trustee. Although 80,000 Hours shared a fiscal sponsor, we could not verify that investigator’s decision authority on its separate award.',
      'In 2018 GiveWell said experience with a former consultant on the advisory board influenced its recommendation for One for the World. It also published cost-effectiveness reasoning, risks and a review plan. We found no award-specific record establishing final approval authority or whether anyone recused themselves for these three awards.'
    ],
    sources:[['Commitment table','https://donations.vipulnaik.com/donor.php?cause_area_filter=Effective+altruism&donor=Open+Philanthropy'],['Trustee disclosure',grant],['80,000 Hours review','https://80000hours.org/2017/12/annual-review/'],['Fiscal sponsorship',sponsor],['GiveWell recommendation','https://www.givewell.org/about/impact/one-for-the-world/july-2018-grant'],['Grant process','https://coefficientgiving.org/research/our-grantmaking-so-far-approach-and-process/']]
  },
  {
    id:'history',name:'History',title:'How much does a shared history explain?',
    lead:'Among 26 Core pairs sharing at least five people, ten had a documented institutional tie. They accounted for 128 of 249 shared-person counts. Treating related organizations as one reduces the excess over simulated overlap.',
    comparisons:[
      ['Original','Repeated overlaps among 156 Core records',[['Observed',407],['Simulation mean',351.9]],
        '15.7% above the simulated mean. The middle 95% of 500 simulations spans 340–364 repeats.'],
      ['Omit ten pairs','Omit only the reviewed pairs with direct historical ties',[['Observed',289],['Simulation mean',254]],
        '13.8% above the simulated mean. The middle 95% spans 241–266. This leaves all links to third parties intact.'],
      ['Group six','Six organizations counted as two families',[['Observed',294],['Simulation mean',266.6]],
        '10.3% above the simulated mean. The middle 95% spans 254–279.5. Each person counts once within a combined group.'],
      ['Group nine','Nine organizations counted as two families',[['Observed',281],['Simulation mean',267.3]],
        '5.1% above the simulated mean, at the upper end of the middle 95% (254–281). Pairs sharing two to four people still number 79 against a mean of 62.5 and a range of 54–71.']
    ],
    context:[
      'Each shared person after the first in a pair counts as one repeat. We applied each rule to the observed network and the same 500 affiliation exchanges used in Core ties. The simulation holds roster sizes, affiliation counts and role combinations fixed. The ranges describe simulation variation only.',
      'The first grouping joins GiveWell with Coefficient Giving and combines CEA, Effective Ventures, Giving What We Can and 80,000 Hours. The broader grouping adds EA Funds, its Animal Welfare Fund and Animal Charity Evaluators to the latter. This deliberately erases later independence. We selected the groups after seeing the overlaps.'
    ],
    sources:[['Institutional split',split],['Fiscal sponsorship',sponsor],['Simulation method','#story/core-ties'],['Institutional timeline','#story/lineage']]
  },
  {
    id:'boards',name:'Boards',title:'How often did board service coincide?',
    lead:'Of 103 organization pairs sharing a recorded board member at some point, 31 had evidence placing a person on both boards on a common day. Timing remains open for the other 72.',
    comparisons:[
      ['Board','Board and board',[['Any time',103],['Same year marker',38],['Common day',31],['19 Dec 2026',29],['Different website hosts that day',26]],
        'The 19 December snapshot covers only 52 of 458 organizations. Of six Core pairs that day, five had support for both roles. Sources conflicted on the sixth.'],
      ['Leadership','Board and leadership',[['Any time',203],['Same year marker',45],['Common day',34],['19 Dec 2026',30],['Different website hosts that day',24]],
        'One person must have both kinds of records at different organizations. A pair counts once even when more than one person qualifies.'],
      ['Executive','Board and CEO or executive director title',[['Any time',64],['Same year marker',22],['Common day',15],['19 Dec 2026',14],['Different website hosts that day',11]],
        'Title wording narrows the leadership measure. Similar responsibilities can appear under other titles.'],
      ['Grants','Board and selected grants-related titles',[['Any time',14],['Same year marker',2],['Common day',2],['19 Dec 2026',2],['Different website hosts that day',2]],
        'A job title cannot establish authority over a particular award.']
    ],
    context:[
      'These checks require roles on both sides beyond index-only evidence. A same-year marker and a common day are separate tests. A documented term can span an observation in a different year. A web roster can be stale and different hosts may repeat a source.',
      'Three of the five supported Core pairs arise from one person serving on three governing bodies. Two also share a second person. Organization families can span legal entities. These are provisional observations about recorded roles.'
    ],
    sources:[['Coefficient Giving',giving],['Good Ventures',good],['GiveWell','https://www.givewell.org/about/people'],['Ambitious Impact','https://www.ambitiousimpact.com/about-us'],['CEA','https://www.centreforeffectivealtruism.org/team']]
  },
  {
    id:'filings',name:'Comparison',title:'Is this network unusual?',
    lead:'Eight US nonprofit filings gave us a common way to compare two small groups. Neither group had a shared full name in any of its six internal pairs. The comparison is too small to establish whether their networks differ.',
    comparisons:[
      ['Shared names','Pairs with a matching name in fiscal 2023 filings',[['Four EA-linked charities',0,6],['Four other charities',0,6]],
        'Matching on first initial and last name also found no pair. All seven common-day board pairs in the archive touching the EA-linked quartet reach outside it.'],
      ['EA-linked','Part VII, Section A entries across four filings',[['GiveWell',18],['The Life You Can Save',6],['Animal Charity Evaluators',9],['Rethink Priorities',16]],
        '49 names across four US organizations. These senior roles cover only part of each organization.'],
      ['Other charities','Part VII, Section A entries across four filings',[['Charity Navigator',22],['Center for Effective Philanthropy',26],['Candid',30],['BBB Wise Giving Alliance',20]],
        '98 names across four other US donor research and assessment charities. The filing samples differ in size.']
    ],
    context:[
      'We checked the same section in each Form 990 for fiscal years ending in 2023, including available continuation pages. No additional entries surfaced. Name comparisons can miss changes in spelling. Filings can also omit working relationships outside listed positions.',
      'A stronger comparison would sample more organizations across multiple years, with comparable size, specialization, age, geography and roster coverage. We would keep employers with zero observed links and track changes in legal identity.'
    ],
    sources:[
      ['GiveWell','https://www.givewell.org/files/ClearFund/Clear_Fund_2023_tax_return_Form_990.pdf#page=9'],
      ['The Life You Can Save','https://www.thelifeyoucansave.org/wp-content/uploads/2025/06/2023-990-Return.pdf#page=8'],
      ['Animal Charity Evaluators',ace+'2023/09/FY2022-23-tax-return.pdf#page=8'],
      ['Rethink Priorities','https://rethinkpriorities.org/wp-content/uploads/2024/11/RP-2023-990-No-Schedule-B.pdf#page=8'],
      ['Charity Navigator','https://apps.irs.gov/pub/epostcard/cor/134148824_202306_990_2024041022355837.pdf#page=8'],
      ['Center for Effective Philanthropy','https://cep.org/wp-content/uploads/2024/08/CEP-2023-990-Full-Return_onlinefile.pdf#page=8'],
      ['Candid','https://cms.candid.org/wp-content/uploads/2025/02/2023-990-Candid.pdf#page=8'],
      ['BBB Wise Giving Alliance','https://media.give.org/wp-content/uploads/2025/08/25180825/bbb-wga-2023-irs-form-990.pdf#page=8']
    ]
  }
];

/** @param {string} slug */
export function evidencePage(slug){
  const current=checks.findIndex(c=>c.id===slug);
  if(current<0)throw new Error('Unknown evidence topic.');
  const item=checks[current],next=checks[current+1];
  const route=(/** @type {Check} */ check)=>'#story/evidence/'+check.id;
  const topics=el('nav',{class:'evidence-topics','aria-label':'Evidence topics'},checks.map(check=>{
    const link=el('a',{href:route(check)},[check.name]);
    if(check===item)link.setAttribute('aria-current','page');
    return link;
  }));
  const plot=el('div',{'aria-live':'polite','aria-atomic':'true'});
  const switches=el('div',{class:'story-choices',role:'group','aria-label':'Comparison'});
  const max=Math.max(1,...item.comparisons.flatMap(([, ,rows])=>rows.map(([,n,total])=>total?0:n)));
  function select(/** @type {number} */ i){
    [...switches.children].forEach((button,j)=>button.setAttribute('aria-pressed',String(j===i)));
    const [,caption,rows,reading]=item.comparisons[i];
    plot.replaceChildren(el('h3',{},[caption]),...rows.map(([label,n,total])=>{
      const pct=100*n/(total??max);
      return el('div',{class:'evidence-row'},[
        el('span',{},[label]),
        el('strong',{},[total?n+' / '+total:n]),
        ...(total?[el('small',{},[Number(pct.toFixed(1))+'%'])]:[]),
        el('div',{'aria-hidden':'true'},[el('i',{style:'width:'+pct+'%'})])
      ]);
    }),el('p',{class:'evidence-reading'},[reading]));
  }
  item.comparisons.forEach(([label],i)=>{
    const button=el('button',{},[label]);
    button.onclick=()=>select(i);
    switches.append(button);
  });
  select(0);
  const links=item.sources.map(([label,href])=>href.startsWith('#')?el('a',{href},[label+' →']):
    el('a',{href,target:'_blank',rel:'noopener noreferrer'},[label+' ↗']));
  return el('article',{class:'evidence-story','aria-labelledby':'story-title'},[
    el('div',{class:'story-copy'},[
      el('div',{class:'story-kicker'},['Evidence   /   0'+(current+1)+' of 0'+checks.length]),
      el('h2',{id:'story-title'},[item.title]),el('p',{class:'story-lead'},[item.lead]),topics
    ]),
    el('section',{class:'evidence-plot','aria-label':item.name},[switches,plot]),
    el('section',{class:'study-detail'},[
      el('div',{},[el('h3',{},['How to read this']),el('p',{},[item.context[0]])]),
      el('div',{},[el('p',{},[item.context[1]]),el('div',{class:'evidence-sources'},links)])
    ]),
    el('div',{class:'story-bottom'},[
      el('a',{href:'#explore'},['← Explore']),
      el('div',{class:'story-sample'},['22 Dec 2026 archive · Sources checked 24 Dec · Independent of map filters']),
      el('a',{href:next?route(next):'#story/causes'},['Next · '+(next?.name??'Causes')+' →'])
    ])
  ]);
}
