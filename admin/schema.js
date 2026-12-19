/*
 * site/admin/schema.js - SDAM content rules (contract: worker/DESIGN.md section 4).
 *
 * One file, three users:
 *   - the Cloudflare Worker (worker/src/content.js imports it; wrangler/esbuild bundles it),
 *   - the admin UI (classic <script defer>, exposed as window.SDAM_SCHEMA),
 *   - the node tests (require()).
 * It is a plain UMD script: no imports, no exports keyword, no build step.
 *
 * canonicalize() validates a collection and rebuilds every object in canonical key order.
 * It never rewrites a string, so unchanged items stay byte-identical to site/data.js.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.SDAM_SCHEMA = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SCHEMA_VERSION = 1; // the "schema" value of GET /api/content
  // 1: the old site/sdam/app.js needed an image on every event, at least 2 events and the home reel's project picture
  //    (DESIGN 4.4).
  // 2 (now): site/sdam/app.js renders events without an image (SDAM mark), any number of events and projects without
  //    that picture (INTEGRATION 10.3 item 5, applied 2026-12-18). The Worker bundles this file: redeploy it after a change.
  var SCHEMA_COMPAT = 2;

  var LIMITS = {
    itemsPerCollection: 1000,
    itemsPerGroup: 500,
    groupsPerBlock: 40,
    labelMax: 60,
    errors: 50,
    collectionMaxBytes: 409600, // canonical JSON of one collection (400 KiB)
    requestMaxBytes: 524288, // PUT body (512 KiB)
    importMaxBytes: 1048576, // POST /api/setup/import body (1 MiB)
    noteMax: 200,
    mediaMaxBytes: 8388608, // 8 MiB
    mediaMinSide: 32,
    mediaMaxSide: 4096,
    mediaMaxPixels: 16777216, // 4096 x 4096 (about 16.8 MP)
    yearMin: 1950,
    eventsMin: SCHEMA_COMPAT === 1 ? 2 : 0,
    historyFrom: 2022 // JNU: lab founded 2022-03-01; earlier years go to the "Before" group
  };

  // Registry order = ETag order (the admin sidebar has its own order, admin.js NAV).
  // shape (DESIGN 4.13), where a collection keeps its items:
  //   'groups'  in named groups (blocks[i].groups[j][list]); free: the editor names and orders groups and items,
  //             otherwise they follow the year (grouping 'year')
  //   'items'   the list `items` of its one block            'history' one block per year (blocks[i].items)
  //   'cards'   the list `groups` of its one block (recruit)  'group'   the items of the one unnamed group (blocks[0].groups[0].items)
  //   'blocks'  every block is an item: a section of a page (profile, timeline, list, text, contact)
  // type 'a|b|c': the collection's slot is every block of these types on its page, in page order (typesOf, slotBlocks).
  var COLLECTIONS = [
    { id: 'students', ko: '재학생', page: 'students', type: 'people', route: '#/students', item: 'member', list: 'members', unit: '명', shape: 'groups', free: true,
      blocks: [{ heading: 'Postgraduate', ko: '대학원생' }, { heading: 'Undergraduate', ko: '학부생' }] },
    { id: 'alumni', ko: '졸업생', page: 'alumni', type: 'people', route: '#/alumni', item: 'member', list: 'members', unit: '명', shape: 'groups', free: true },
    { id: 'events', ko: '이벤트', page: 'events', type: 'events', route: '#/events', item: 'event', list: 'items', unit: '건', shape: 'items' },
    { id: 'notice', ko: '공지', page: 'home', type: 'notice', route: '#/home', item: 'notice', list: 'items', unit: '개', heading: 'Notice', shape: 'items' },
    { id: 'papers', ko: '논문', page: 'paper', type: 'publications', route: '#/paper', item: 'paper', list: 'items', unit: '편',
      grouping: 'year', before: '~2021 (Before JNU)', shape: 'groups' },
    { id: 'patents', ko: '특허', page: 'patent', type: 'patents', route: '#/patent', item: 'patent', list: 'items', unit: '건',
      grouping: 'year', before: '~2021(Before JNU)', shape: 'groups' },
    { id: 'conferences', ko: '학회 발표', page: 'conferences', type: 'conferences', route: '#/conferences', item: 'conference', list: 'items', unit: '건',
      grouping: 'year', before: null, shape: 'groups' },
    { id: 'projects', ko: '연구 과제', page: 'project', type: 'projects', route: '#/project', item: 'project', list: 'items', unit: '건',
      grouping: 'year', before: '~2021 (Before JNU)', shape: 'groups' },
    { id: 'history', ko: '연혁', page: 'history', type: 'timeline', route: '#/history', item: 'history', list: 'items', unit: '건', kind: 'history', shape: 'history' },
    // 2026-12-18, owner: "장비목록이랑 다른 부분도 admin에서 수정할수 있게 해줘". A collection the database does not have yet
    // starts from data.js in the admin and is created by its first save (PUT with baseRevision 0, DESIGN 4.13).
    { id: 'equipment', ko: '장비', page: 'equipment', type: 'equipment', route: '#/equipment', item: 'equipment', list: 'items', unit: '종', shape: 'groups', free: true },
    { id: 'professor', ko: '교수 소개', page: 'professor', type: 'profile|timeline|list', route: '#/professor', item: 'section', unit: '개', shape: 'blocks',
      sections: ['profile', 'timeline', 'list'], first: 'profile', max: 20 },
    { id: 'recruit', ko: '모집 안내', page: 'people', type: 'recruit', route: '#/people', item: 'recruit', unit: '개', shape: 'cards', heading: 'Join us!', min: 1, max: 8 },
    { id: 'intro', ko: '홈 소개글', page: 'home', type: 'text', route: '#/home', item: 'section', unit: '개', shape: 'blocks', sections: ['text'], single: true, textMin: 1 },
    { id: 'topics', ko: '연구 분야', page: 'home', type: 'topics', route: '#/home', item: 'topic', list: 'items', unit: '개', shape: 'items', heading: 'Topics', min: 1, max: 6 },
    { id: 'research', ko: '연구 소개 글', page: 'research', type: 'text', route: '#/research', item: 'section', unit: '개', shape: 'blocks', sections: ['text'], max: 6 },
    { id: 'selected', ko: '대표 논문', page: 'publication', type: 'publications', route: '#/publication', item: 'paper', list: 'items', unit: '편', shape: 'group',
      heading: 'Selected Papers', max: 30 },
    { id: 'contact', ko: '연락처', page: 'contact', type: 'contact', route: '#/contact', item: 'section', unit: '개', shape: 'blocks', sections: ['contact'], single: true }
  ];
  var BY_ID = Object.create(null); // no prototype: collection('__proto__') or ('toString') is unknown, not Object.prototype
  COLLECTIONS.forEach(function (c) { BY_ID[c.id] = c; });

  // ------------------------------------------------------------------ patterns
  // control and bidi characters, invisible characters (zero width, word joiner, BOM, Arabic letter mark) and U+FFFD
  var BAD_CHAR = /[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028\u2029\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff\ufffd]/;
  var EDGE_SPACE = /^\s|\s$/;
  var ASSET_RE = /^assets\/[A-Za-z0-9_.-]{1,80}\.(jpg|jpeg|png|webp)$/;
  var MEDIA_RE = /^media\/\d{4}\/[0-9a-f]{32}\.(jpg|png|webp)$/;
  // DOI suffix: the characters Crossref recommends (no quotes, < >, backslash or spaces; they would also break links)
  var DOI_RE = /^https:\/\/doi\.org\/10\.\d{4,9}\/[-._;()\/:A-Za-z0-9%]+$/;
  var PAPER_DATE_RE = /^\d{1,2} (JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC) \d{4}$/;
  var PERIOD_RE = /^\d{4}\.\d{2}\.-\d{4}\.\d{2}\.$/;
  var YEAR_START_RE = /^\d{4}\./;
  var YEAR_LABEL_RE = /^\d{4}$/;
  var DIGITS_RE = /^[0-9]+$/; // Python str.isdigit() for the labels allowed here
  var OTHER_DIGIT_RE = /(?![0-9])\p{N}/u;
  // links and contact details (2026-12-18): only these schemes reach an href on the site (never javascript: or data:)
  var URL_RE = /^https:\/\/[^\s"'<>\\]+$/;
  var HREF_RE = /^(https:\/\/[^\s"'<>\\]+|mailto:[^\s"'<>\\@]+@[^\s"'<>\\@]+\.[^\s"'<>\\@]+|tel:\+?[0-9]{3,20})$/;
  var EMAIL_RE = /^[^\s"'<>\\@]+@[^\s"'<>\\@]+\.[^\s"'<>\\@]+$/;
  var MAILTO_RE = /^mailto:[^\s"'<>\\@]+@[^\s"'<>\\@]+\.[^\s"'<>\\@]+$/;
  var PHONE_RE = /^\+?[0-9][0-9 ()-]{2,30}$/;
  var TEL_RE = /^tel:\+?[0-9]{3,20}$/;
  var WORD_RE = /^[a-z]{1,20}$/;
  var MONTHS = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };

  function maxYear() { // KST year + 1
    return new Date(Date.now() + 9 * 3600 * 1000).getUTCFullYear() + 1;
  }

  // ------------------------------------------------------------------ fields (labels, help, limits)
  var IMAGE_FORMAT = '사진 경로 형식이 틀립니다. 사진을 다시 올려 주세요.';
  var FIELDS = {
    group: {
      label: { label: '그룹 이름', max: 60, required: true, help: '예: M.S. Course' }
    },
    member: {
      nameKo: { label: '이름 (한글)', max: 30, help: '예: 홍길동' },
      nameEn: { label: '이름 (영문)', max: 60, help: '예: Gildong Hong' },
      photo: { label: '사진', image: 'portrait', help: '세로 사진(3:4)이 잘 맞습니다. 올릴 때 긴 변 900px로 줄이고 위치 정보(EXIF)는 지웁니다.' },
      period: { label: '기간', max: 40, help: '예: 2026. 03. ~ · 파트타임이면 2026. 03. ~ (Part time)' },
      lines: { label: '소개', list: true, maxItems: 8, max: 150, help: '한 줄에 하나씩 적어 주세요 (학력, 경력, 연구 분야). 사이트에 적은 그대로 나옵니다.' }
    },
    event: {
      title: { label: '제목', max: 100, required: true, help: '예: 2024 자동차공학회 추계학술대회 및 전시회' },
      date: { label: '날짜', max: 30, required: true, pattern: YEAR_START_RE, format: '날짜는 2026.3.14 처럼 연도 4자리 뒤에 점(.)을 찍어 적어 주세요.',
        help: '예: 2024.11.20~23. 달력에서 고르면 2026.3.14 꼴로 들어갑니다.' },
      text: { label: '내용', max: 300, help: '예: 포스터 발표 - 홍길동, …' },
      image: { label: '사진', image: 'photo', required: SCHEMA_COMPAT === 1,
        help: '가로 사진이 잘 맞습니다 (사이트에서는 4:3으로 잘려 보입니다). 긴 변 1920px로 줄여 올립니다.' }
    },
    notice: {
      text: { label: '공지 문장', max: 400, required: true, maxItems: 8,
        help: '‘2027학년도 1학기 석사과정 대학원생을 모집합니다’처럼 ‘YYYY학년도 N학기 ○○과정 대학원생을 모집합니다’를 그대로 쓰면 홈 화면과 메뉴에 모집 시기가 강조되어 보입니다. 이메일 주소는 자동으로 링크가 됩니다.' }
    },
    paper: {
      authors: { label: '저자', max: 600, required: true, help: '논문에 적힌 순서대로 쉼표로 구분하고, 교신저자는 *를 붙입니다 (예: Junhyuk Son, Daeyong Kim*).' },
      title: { label: '제목', max: 400, required: true, help: '' },
      venue: { label: '학술지', max: 200, help: '예: Metals' },
      tail: { label: '권 (연도), 쪽', max: 100, help: '예: 16 (2026), 561. 괄호 안 연도로 ‘연도’가 자동으로 채워집니다.' },
      doi: { label: 'DOI', max: 200, pattern: DOI_RE, format: 'DOI 형식이 틀립니다 (예: 10.3390/met16060561).',
        help: '10.xxxx/… 또는 https://doi.org/… 를 붙여 넣으세요.' },
      date: { label: '게재일', max: 20, pattern: PAPER_DATE_RE, format: '게재일은 22 MAY 2026 꼴로 적어 주세요 (일 · 영문 월 3글자 · 연도).',
        help: '예: 22 MAY 2026' },
      year: { label: '연도', integer: true, required: true, help: '‘권 (연도), 쪽’의 괄호 안 연도나 게재일에서 채워집니다. 고칠 수 있습니다.' },
      text: { label: '전체 서지', max: 1000, required: true, help: '저자, 제목, 학술지, 권 (연도), 쪽을 이어 붙인 문장입니다.' }
    },
    patent: {
      inventors: { label: '발명자', max: 400, required: true, help: '쉼표로 구분' },
      title: { label: '발명의 명칭', max: 500, required: true, help: '' },
      number: { label: '등록번호', max: 40, required: true, help: '예: 10-2013926 (국내) · US 8,793,877 B2' },
      date: { label: '등록일', max: 30, required: true, help: '예: 2019.08.19' },
      related: { label: '관련 특허', list: true, maxItems: 5, help: '예: EP 2 511 021 B1 · 27 April 2016' },
      relatedNumber: { label: '관련 특허 번호', max: 40, required: true, help: '' },
      relatedDate: { label: '관련 특허 날짜', max: 30, required: true, help: '' },
      text: { label: '전체 서지', max: 1000, required: true, help: '발명자, 발명의 명칭을 이어 붙인 문장입니다.' }
    },
    conference: {
      authors: { label: '발표자', max: 300, required: true, help: '교신저자는 * (예: 김현우, 김대용*)' },
      title: { label: '제목', max: 300, required: true, help: '' },
      event: { label: '학회명', max: 200, required: true, help: '예: 2024 한국자동차공학회 · 추계학술대회 및 전시회' },
      tail: { label: '일시 · 장소', max: 120, help: '예: 2024년 11월, 제주, 신화월드 랜딩컨벤션센터' },
      code: { label: '발표 번호', max: 40, help: '예: 24AKSAE_F077' },
      year: { label: '연도', integer: true, required: true, help: '‘일시 · 장소’의 ‘YYYY년’이나 학회명 앞의 연도에서 채워집니다.' },
      text: { label: '전체 서지', max: 1000, required: true, help: '발표자, 제목, 학회명, 일시 · 장소를 이어 붙인 문장입니다.' }
    },
    project: {
      titleKo: { label: '과제명 (한글)', max: 200, required: true, help: '' },
      // titleEn, role, funder and program are optional since 2026-12-18 (the owner's new projects have only some of
      // them on record); site/sdam/app.js leaves out what an item does not have
      titleEn: { label: '과제명 (영문)', max: 300, help: '적으면 사이트에서 한글 과제명 아래에 함께 나옵니다.' },
      role: { label: '역할', max: 30, help: '예: PI · Co-PI · 참여' },
      funder: { label: '지원 기관', max: 150, help: '예: 산업통상자원부-한국산업기술진흥원(KIAT)' },
      program: { label: '사업명', max: 200, help: '' },
      period: { label: '기간', max: 18, required: true, pattern: PERIOD_RE, format: '기간은 2024.04.-2028.12. 꼴로 적어 주세요.',
        help: '예: 2024.04.-2028.12.' },
      partners: { label: '참여 기업', max: 200, help: '예: (주)호원' },
      keywords: { label: '키워드', list: true, maxItems: 10, max: 60, help: '한 줄에 하나씩 적어 주세요.' },
      image: { label: '대표 그림', image: 'render', help: '투명 배경 PNG는 그대로 투명하게 올립니다 (긴 변 1600px).' }
    },
    history: {
      date: { label: '날짜', max: 30, required: true, pattern: YEAR_START_RE, format: '날짜는 2024.9.1 처럼 연도 4자리 뒤에 점(.)을 찍어 적어 주세요.',
        help: '예: 2024.9.1. 연도 4자리로 시작해야 하고, 그 연도 묶음에 들어갑니다.' },
      text: { label: '내용', max: 200, required: true,
        help: '예: 홍길동 석사과정 합류. 이름 뒤에 ‘학부생 · 석사과정 · 박사과정’을 쓰면 사이트에서 이름이 굵게 보입니다.' }
    },
    // ---- 2026-12-18: the rest of the site (DESIGN 4.13)
    equipment: {
      name: { label: '이름', max: 120, required: true, help: '예: Universal Test Machine (UTM) · CATIA' },
      model: { label: '모델 · 제조사', max: 120, help: '예: MINOS-100 (MTDI Co.)' },
      specs: { label: '사양', list: true, maxItems: 8, max: 120, help: '한 줄에 하나씩 적어 주세요 (예: 100kN (10tonf)). 사이트에 작은 알약 모양으로 나옵니다.' },
      image: { label: '사진 · 로고', image: 'render',
        help: '장비 사진이나 소프트웨어 로고 (긴 변 1600px로 줄여 올립니다). 배경이 투명한 PNG 로고는 투명하게 남고, 다크 모드에서는 밝은 판 위에 보입니다.' }
    },
    topic: {
      title: { label: '분야 이름', max: 80, required: true, help: '예: Design for Mobility. 첫 낱말은 굵게, 나머지는 둘째 줄에 보입니다.' },
      accent: { label: '분야 색', required: true, pattern: /^(maroon|yellow|green)$/, format: '분야 색은 설계(마룬) · 생산(옐로) · 역학(그린) 중에서 고릅니다.',
        help: '분야 표시(설계 · 생산 · 역학)와 색이 함께 바뀝니다.' },
      image: { label: '그림', image: 'render', required: true, help: '배경이 투명한 PNG가 잘 맞습니다 (긴 변 1600px). 홈 화면과 연구 분야 화면에 크게 나옵니다.' },
      bullets: { label: '연구 주제', list: true, maxItems: 6, max: 150,
        help: '한 줄에 하나씩 적어 주세요. 괄호나 ‘of’ 앞까지가 굵게 보입니다 (예: MMX/MMI (Multi-Material Mix/Integration)).' }
    },
    recruit: {
      lang: { label: '언어', required: true, pattern: /^(ko|en)$/, format: '언어는 한국어(ko)나 영어(en)입니다.', help: '카드 위에 KO · EN으로 표시됩니다.' },
      title: { label: '제목', max: 80, required: true, help: '예: 대학원생 석박사 연구원' },
      paragraphs: { label: '본문', list: true, minItems: 1, maxItems: 5, max: 1500, help: '문단마다 줄을 바꿔 주세요 (Enter).' }
    },
    profile: {
      name: { label: '이름 (영문)', max: 60, required: true, help: '예: Daeyong KIM. 한글 이름(김대용 교수)은 옆에 그대로 나옵니다.' },
      degree: { label: '학위', max: 40, help: '예: Ph. D.' },
      position: { label: '직위', max: 60, help: '예: Professor' },
      photo: { label: '사진', image: 'portrait', required: true, help: '세로 사진(3:4)이 잘 맞습니다. 올릴 때 긴 변 900px로 줄이고 위치 정보(EXIF)는 지웁니다.' },
      fields: { label: '연락 정보', maxItems: 10, help: '이메일 · 전화번호 · ORCID · https:// 주소는 링크가 자동으로 붙습니다.' },
      fieldLabel: { label: '항목 이름', max: 40, required: true, help: '' },
      fieldValue: { label: '내용', max: 200, required: true, help: '' },
      fieldHref: { label: '링크', max: 300, pattern: HREF_RE, format: '링크는 https:// · mailto: · tel: 로 시작해야 합니다.', help: '' },
      linksLabel: { label: '링크 묶음 이름', max: 40, help: '예: Profile' },
      links: { label: '프로필 링크', maxItems: 10, help: 'Google Scholar처럼 이름과 주소를 적습니다. 주소가 없으면 사이트에 ‘링크 준비 중’으로 보입니다.' },
      linkLabel: { label: '이름', max: 60, required: true, help: '' },
      linkUrl: { label: '주소', max: 300, pattern: URL_RE, format: '주소는 https:// 로 시작해야 합니다.', help: '' }
    },
    timeline: {
      heading: { label: '제목', max: 60, required: true, help: '예: Education · Award & Honor' },
      kind: { label: '종류', max: 20, pattern: WORD_RE, format: '종류는 영문 소문자 낱말입니다.', help: '' },
      items: { label: '항목', minItems: 1, maxItems: 80, help: '기간과 내용을 한 줄씩 적습니다. 위에서부터 사이트에 나옵니다.' },
      date: { label: '기간', max: 40, required: true, help: '예: 2023.03 - Present' },
      text: { label: '내용', max: 400, required: true, help: '' }
    },
    list: {
      heading: { label: '제목', max: 60, required: true, help: '예: Lecture' },
      items: { label: '항목', list: true, minItems: 1, maxItems: 80, max: 400, help: '한 줄에 하나씩 적어 주세요.' }
    },
    text: {
      heading: { label: '제목', max: 60, required: true, help: '예: Research Interest' },
      paragraphs: { label: '본문', list: true, maxItems: 10, max: 2000, help: '문단마다 줄을 바꿔 주세요 (Enter).' }
    },
    contact: {
      heading: { label: '제목', max: 60, required: true, help: '예: Contact us' },
      name: { label: '이름', max: 80, required: true, help: '예: Professor Daeyong Kim' },
      affiliation: { label: '소속', max: 300, required: true, help: '' },
      phone: { label: '전화', max: 40, required: true, pattern: PHONE_RE, format: '전화번호는 숫자와 + - ( ) 빈칸으로 적어 주세요.', help: '예: +82-62-530-4228' },
      email: { label: '이메일', max: 120, required: true, pattern: EMAIL_RE, format: '이메일 주소 형식이 틀립니다.', help: '' },
      emailNote: { label: '이메일 옆 설명', max: 60, help: '예: (Prof. D. Kim)' },
      phoneHref: { label: '전화 링크', max: 60, pattern: TEL_RE, format: '전화 링크는 tel:+8262… 꼴입니다.', help: '' },
      emailHref: { label: '이메일 링크', max: 200, pattern: MAILTO_RE, format: '이메일 링크는 mailto:… 꼴입니다.', help: '' },
      locationsHeading: { label: '캠퍼스 묶음 제목', max: 60, required: true, help: '예: Location' },
      locations: { label: '캠퍼스', maxItems: 6, help: '' },
      campus: { label: '캠퍼스 이름', max: 80, required: true, help: '예: Gwangju-YONGBONG Campus' },
      address: { label: '주소', max: 300, required: true, help: '' },
      rooms: { label: '방', maxItems: 6, help: '예: Office · Room 306' },
      roomLabel: { label: '이름', max: 40, required: true, help: '' },
      roomValue: { label: '호실', max: 60, required: true, help: '' }
    }
  };

  // Upload kinds (DESIGN 4.11). The admin UI resizes before upload; the Worker only checks.
  var UPLOAD_KINDS = {
    portrait: { maxEdge: 900, type: 'image/jpeg', quality: 0.86, bg: 'photo' },
    photo: { maxEdge: 1920, type: 'image/jpeg', quality: 0.85, bg: 'photo' },
    render: { maxEdge: 1600, type: 'image/png-or-jpeg', quality: 0.88, bg: 'white' }
  };

  // ------------------------------------------------------------------ Korean particles
  function finalConsonant(word) {
    var s = String(word);
    for (var i = s.length - 1; i >= 0; i--) {
      var c = s.charCodeAt(i);
      if (c >= 0xac00 && c <= 0xd7a3) return (c - 0xac00) % 28 !== 0;
      var ch = s.charAt(i);
      if (/[0-9]/.test(ch)) return '0136780'.indexOf(ch) >= 0; // 영 일 삼 육 칠 팔
      if (/[A-Za-z]/.test(ch)) return 'LMNRlmnr'.indexOf(ch) >= 0; // 엘 엠 엔 알
    }
    return false;
  }
  function josa(word, withFinal, withoutFinal) { return word + (finalConsonant(word) ? withFinal : withoutFinal); }

  function msgRequired(def) {
    if (def.image) return josa(def.label, '을', '를') + ' 넣어 주세요.';
    return josa(def.label, '을', '를') + ' 적어 주세요.';
  }
  function msgTooLong(def, n) { return josa(def.label, '은', '는') + ' ' + def.max + '자까지 쓸 수 있습니다 (지금 ' + n + '자).'; }
  function msgTooMany(def, max) { return josa(def.label, '은', '는') + ' ' + max + '개까지 넣을 수 있습니다.'; }
  function msgTooFew(def, min) { return josa(def.label, '은', '는') + ' ' + min + '개 이상 있어야 합니다.'; }
  function msgType(def) { return def.label + '의 형식이 틀립니다.'; }

  // ------------------------------------------------------------------ helpers
  function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
  function ptr(base, key) { return base + '/' + String(key).replace(/~/g, '~0').replace(/\//g, '~1'); }
  function hasLoneSurrogate(s) {
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c >= 0xd800 && c <= 0xdbff) {
        var d = s.charCodeAt(i + 1);
        if (d >= 0xdc00 && d <= 0xdfff) { i++; continue; }
        return true;
      }
      if (c >= 0xdc00 && c <= 0xdfff) return true;
    }
    return false;
  }
  function cpLength(s) {
    var n = 0;
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
        var d = s.charCodeAt(i + 1);
        if (d >= 0xdc00 && d <= 0xdfff) i++;
      }
      n++;
    }
    return n;
  }
  function isImagePath(v) { return typeof v === 'string' && (ASSET_RE.test(v) || MEDIA_RE.test(v)); }
  function isMediaPath(v) { return typeof v === 'string' && MEDIA_RE.test(v); }
  function isYearLabel(label) { return typeof label === 'string' && YEAR_LABEL_RE.test(label); }

  function Ctx() { this.errors = []; this.items = 0; }
  Ctx.prototype.err = function (path, code, message) {
    if (this.errors.length < LIMITS.errors) this.errors.push({ path: path, code: code, message: message });
  };

  function checkKeys(ctx, obj, allowed, path) {
    Object.keys(obj).forEach(function (k) {
      if (allowed.indexOf(k) < 0) ctx.err(ptr(path, k), 'unknown_key', '알 수 없는 키 ‘' + k + '’가 들어 있습니다.');
    });
  }

  // Validates one string field. Returns the value when present (even if invalid), undefined when absent.
  // Optional fields given as null or '' count as absent (the key is omitted, never stored empty).
  function str(ctx, v, path, def) {
    if (v === undefined || v === null || v === '') {
      if (def.required) ctx.err(path, 'required', msgRequired(def));
      return undefined;
    }
    if (typeof v !== 'string') { ctx.err(path, 'type', msgType(def)); return undefined; }
    if (BAD_CHAR.test(v) || hasLoneSurrogate(v)) {
      ctx.err(path, 'bad_char', def.label + '에 쓸 수 없는 문자(줄바꿈, 제어 문자, 방향 제어 문자, 보이지 않는 문자, 깨진 글자 � 등)가 들어 있습니다.');
    } else if (EDGE_SPACE.test(v)) {
      ctx.err(path, 'spaces', def.label + '의 맨 앞이나 맨 뒤에 빈칸이 있습니다.');
    }
    if (def.max) {
      var n = cpLength(v);
      if (n > def.max) ctx.err(path, 'too_long', msgTooLong(def, n));
    }
    if (def.image && !isImagePath(v)) ctx.err(path, 'format', IMAGE_FORMAT);
    if (def.pattern && !def.pattern.test(v)) ctx.err(path, 'format', def.format || msgType(def));
    return v;
  }

  function strList(ctx, v, path, def) { // lines, keywords: always present, [] allowed
    if (v === undefined || v === null) return [];
    if (!Array.isArray(v)) { ctx.err(path, 'type', msgType(def)); return []; }
    if (v.length > def.maxItems) ctx.err(path, 'too_many', msgTooMany(def, def.maxItems));
    if (def.minItems && v.length < def.minItems) ctx.err(path, 'too_few', msgTooFew(def, def.minItems));
    var out = [];
    for (var i = 0; i < v.length; i++) {
      var p = ptr(path, i);
      if (v[i] === '' || v[i] === null || v[i] === undefined) { ctx.err(p, 'required', '빈 줄은 지워 주세요.'); continue; }
      var s = str(ctx, v[i], p, { label: def.label, max: def.max, required: true });
      if (s !== undefined) out.push(s);
    }
    return out;
  }
  // rows of objects (profile fields and links, timeline rows, campuses, rooms): always present, [] allowed
  function rowsOf(ctx, v, path, def, fn) {
    if (v === undefined || v === null) v = [];
    if (!Array.isArray(v)) { ctx.err(path, 'type', msgType(def)); return []; }
    if (def.maxItems && v.length > def.maxItems) ctx.err(path, 'too_many', msgTooMany(def, def.maxItems));
    if (def.minItems && v.length < def.minItems) ctx.err(path, 'too_few', msgTooFew(def, def.minItems));
    var out = [];
    v.forEach(function (r, i) {
      var rp = path + '/' + i;
      if (!isObj(r)) { ctx.err(rp, 'type', def.label + ' 줄의 형식이 틀립니다.'); return; }
      out.push(fn(r, rp));
    });
    return out;
  }

  function yearField(ctx, v, path, def) {
    if (v === undefined || v === null || v === '') { ctx.err(path, 'required', msgRequired(def)); return undefined; }
    var hi = maxYear();
    if (typeof v !== 'number' || !Number.isInteger(v)) { ctx.err(path, 'type', '연도는 ' + LIMITS.yearMin + '–' + hi + ' 사이 숫자입니다.'); return undefined; }
    if (v < LIMITS.yearMin || v > hi) ctx.err(path, 'format', '연도는 ' + LIMITS.yearMin + '–' + hi + ' 사이 숫자입니다.');
    return v;
  }

  function put(out, key, v) { if (v !== undefined) out[key] = v; }

  // ------------------------------------------------------------------ item rules (canonical key order)
  function canonMember(ctx, m, path) {
    var F = FIELDS.member;
    if (!isObj(m)) { ctx.err(path, 'type', '구성원 항목의 형식이 틀립니다.'); return undefined; }
    checkKeys(ctx, m, ['nameKo', 'nameEn', 'photo', 'period', 'lines'], path);
    var out = {};
    put(out, 'nameKo', str(ctx, m.nameKo, path + '/nameKo', F.nameKo));
    put(out, 'nameEn', str(ctx, m.nameEn, path + '/nameEn', F.nameEn));
    if (out.nameKo === undefined && out.nameEn === undefined && (m.nameKo === undefined || m.nameKo === null || m.nameKo === '') &&
        (m.nameEn === undefined || m.nameEn === null || m.nameEn === '')) {
      ctx.err(path + '/nameKo', 'required', '한글 이름이나 영문 이름 중 하나는 꼭 적어 주세요.');
    }
    put(out, 'photo', str(ctx, m.photo, path + '/photo', F.photo));
    put(out, 'period', str(ctx, m.period, path + '/period', F.period));
    out.lines = strList(ctx, m.lines, path + '/lines', F.lines);
    return out;
  }

  function canonEvent(ctx, it, path) {
    var F = FIELDS.event;
    if (!isObj(it)) { ctx.err(path, 'type', '이벤트 항목의 형식이 틀립니다.'); return undefined; }
    checkKeys(ctx, it, ['title', 'date', 'text', 'image'], path);
    var out = {};
    put(out, 'title', str(ctx, it.title, path + '/title', F.title));
    put(out, 'date', str(ctx, it.date, path + '/date', F.date));
    put(out, 'text', str(ctx, it.text, path + '/text', F.text));
    put(out, 'image', str(ctx, it.image, path + '/image', F.image));
    return out;
  }

  function substrings(ctx, out, path, keys, message) {
    if (typeof out.text !== 'string' || !isObj(out.parts)) return;
    keys.forEach(function (k) {
      var v = out.parts[k];
      if (typeof v === 'string' && v && out.text.indexOf(v) < 0) ctx.err(path + '/parts/' + k, 'not_substring', message);
    });
  }

  function canonPaper(ctx, it, path) {
    var F = FIELDS.paper;
    if (!isObj(it)) { ctx.err(path, 'type', '논문 항목의 형식이 틀립니다.'); return undefined; }
    checkKeys(ctx, it, ['text', 'doi', 'date', 'year', 'parts'], path);
    var out = {};
    put(out, 'text', str(ctx, it.text, path + '/text', F.text));
    put(out, 'doi', str(ctx, it.doi, path + '/doi', F.doi));
    put(out, 'date', str(ctx, it.date, path + '/date', F.date));
    put(out, 'year', yearField(ctx, it.year, path + '/year', F.year));
    if (!isObj(it.parts)) {
      ctx.err(path + '/parts', it.parts === undefined ? 'required' : 'type', '저자 · 제목이 없습니다.');
    } else {
      checkKeys(ctx, it.parts, ['authors', 'title', 'venue'], path + '/parts');
      var parts = {};
      put(parts, 'authors', str(ctx, it.parts.authors, path + '/parts/authors', F.authors));
      put(parts, 'title', str(ctx, it.parts.title, path + '/parts/title', F.title));
      put(parts, 'venue', str(ctx, it.parts.venue, path + '/parts/venue', F.venue));
      out.parts = parts;
      substrings(ctx, out, path, ['authors', 'title', 'venue'], '저자 · 제목 · 학술지는 전체 서지 문장 안에 그대로 들어 있어야 합니다.');
    }
    return out;
  }

  function canonPatent(ctx, it, path) {
    var F = FIELDS.patent;
    if (!isObj(it)) { ctx.err(path, 'type', '특허 항목의 형식이 틀립니다.'); return undefined; }
    checkKeys(ctx, it, ['text', 'number', 'date', 'related', 'parts'], path);
    var out = {};
    put(out, 'text', str(ctx, it.text, path + '/text', F.text));
    put(out, 'number', str(ctx, it.number, path + '/number', F.number));
    put(out, 'date', str(ctx, it.date, path + '/date', F.date));
    if (it.related !== undefined && it.related !== null) {
      if (!Array.isArray(it.related)) ctx.err(path + '/related', 'type', msgType(F.related));
      else {
        if (it.related.length > F.related.maxItems) ctx.err(path + '/related', 'too_many', msgTooMany(F.related, F.related.maxItems));
        var rel = [];
        it.related.forEach(function (r, i) {
          var rp = path + '/related/' + i;
          if (!isObj(r)) { ctx.err(rp, 'type', msgType(F.related)); return; }
          checkKeys(ctx, r, ['number', 'date'], rp);
          var o = {};
          put(o, 'number', str(ctx, r.number, rp + '/number', F.relatedNumber));
          put(o, 'date', str(ctx, r.date, rp + '/date', F.relatedDate));
          rel.push(o);
        });
        if (rel.length) out.related = rel;
      }
    }
    if (!isObj(it.parts)) {
      ctx.err(path + '/parts', it.parts === undefined ? 'required' : 'type', '발명자 · 발명의 명칭이 없습니다.');
    } else {
      checkKeys(ctx, it.parts, ['inventors', 'title'], path + '/parts');
      var parts = {};
      put(parts, 'inventors', str(ctx, it.parts.inventors, path + '/parts/inventors', F.inventors));
      put(parts, 'title', str(ctx, it.parts.title, path + '/parts/title', F.title));
      out.parts = parts;
      substrings(ctx, out, path, ['inventors', 'title'], '발명자 · 발명의 명칭은 전체 서지 문장 안에 그대로 들어 있어야 합니다.');
    }
    return out;
  }

  function canonConference(ctx, it, path) {
    var F = FIELDS.conference;
    if (!isObj(it)) { ctx.err(path, 'type', '학회 발표 항목의 형식이 틀립니다.'); return undefined; }
    checkKeys(ctx, it, ['text', 'code', 'year', 'parts'], path);
    var out = {};
    put(out, 'text', str(ctx, it.text, path + '/text', F.text));
    put(out, 'code', str(ctx, it.code, path + '/code', F.code));
    put(out, 'year', yearField(ctx, it.year, path + '/year', F.year));
    if (!isObj(it.parts)) {
      ctx.err(path + '/parts', it.parts === undefined ? 'required' : 'type', '발표자 · 제목 · 학회명이 없습니다.');
    } else {
      checkKeys(ctx, it.parts, ['authors', 'title', 'event'], path + '/parts');
      var parts = {};
      put(parts, 'authors', str(ctx, it.parts.authors, path + '/parts/authors', F.authors));
      put(parts, 'title', str(ctx, it.parts.title, path + '/parts/title', F.title));
      put(parts, 'event', str(ctx, it.parts.event, path + '/parts/event', F.event));
      out.parts = parts;
      substrings(ctx, out, path, ['authors', 'title', 'event'], '발표자 · 제목 · 학회명은 전체 서지 문장 안에 그대로 들어 있어야 합니다.');
    }
    return out;
  }

  function canonProject(ctx, it, path) {
    var F = FIELDS.project;
    if (!isObj(it)) { ctx.err(path, 'type', '연구 과제 항목의 형식이 틀립니다.'); return undefined; }
    checkKeys(ctx, it, ['titleKo', 'titleEn', 'role', 'funder', 'program', 'period', 'partners', 'keywords', 'image'], path);
    var out = {};
    ['titleKo', 'titleEn', 'role', 'funder', 'program', 'period', 'partners'].forEach(function (k) {
      put(out, k, str(ctx, it[k], path + '/' + k, F[k]));
    });
    out.keywords = strList(ctx, it.keywords, path + '/keywords', F.keywords);
    put(out, 'image', str(ctx, it.image, path + '/image', F.image));
    return out;
  }

  function canonHistoryEntry(ctx, it, path) {
    var F = FIELDS.history;
    if (!isObj(it)) { ctx.err(path, 'type', '연혁 항목의 형식이 틀립니다.'); return undefined; }
    checkKeys(ctx, it, ['date', 'text'], path);
    var out = {};
    put(out, 'date', str(ctx, it.date, path + '/date', F.date));
    put(out, 'text', str(ctx, it.text, path + '/text', F.text));
    return out;
  }

  function canonNotice(ctx, v, path) {
    return str(ctx, v, path, FIELDS.notice.text);
  }

  // ---- 2026-12-18: equipment, topics, recruit cards and page sections (DESIGN 4.13)
  function canonEquipment(ctx, it, path) {
    var F = FIELDS.equipment;
    if (!isObj(it)) { ctx.err(path, 'type', '장비 항목의 형식이 틀립니다.'); return undefined; }
    checkKeys(ctx, it, ['name', 'model', 'specs', 'image'], path);
    var out = {};
    put(out, 'name', str(ctx, it.name, path + '/name', F.name));
    put(out, 'model', str(ctx, it.model, path + '/model', F.model));
    out.specs = strList(ctx, it.specs, path + '/specs', F.specs);
    put(out, 'image', str(ctx, it.image, path + '/image', F.image));
    return out;
  }
  function canonTopic(ctx, it, path) {
    var F = FIELDS.topic;
    if (!isObj(it)) { ctx.err(path, 'type', '연구 분야 항목의 형식이 틀립니다.'); return undefined; }
    checkKeys(ctx, it, ['title', 'accent', 'image', 'bullets'], path);
    var out = {};
    put(out, 'title', str(ctx, it.title, path + '/title', F.title));
    put(out, 'accent', str(ctx, it.accent, path + '/accent', F.accent));
    put(out, 'image', str(ctx, it.image, path + '/image', F.image));
    out.bullets = strList(ctx, it.bullets, path + '/bullets', F.bullets);
    return out;
  }
  function canonRecruit(ctx, it, path) {
    var F = FIELDS.recruit;
    if (!isObj(it)) { ctx.err(path, 'type', '모집 안내 카드의 형식이 틀립니다.'); return undefined; }
    checkKeys(ctx, it, ['lang', 'title', 'paragraphs'], path);
    var out = {};
    put(out, 'lang', str(ctx, it.lang, path + '/lang', F.lang));
    put(out, 'title', str(ctx, it.title, path + '/title', F.title));
    out.paragraphs = strList(ctx, it.paragraphs, path + '/paragraphs', F.paragraphs);
    return out;
  }
  function canonProfile(ctx, b, path) {
    var F = FIELDS.profile;
    checkKeys(ctx, b, ['type', 'name', 'degree', 'position', 'photo', 'fields', 'linksLabel', 'links'], path);
    var out = { type: 'profile' };
    ['name', 'degree', 'position', 'photo'].forEach(function (k) { put(out, k, str(ctx, b[k], path + '/' + k, F[k])); });
    out.fields = rowsOf(ctx, b.fields, path + '/fields', F.fields, function (r, rp) {
      checkKeys(ctx, r, ['label', 'value', 'href'], rp);
      var o = {};
      put(o, 'label', str(ctx, r.label, rp + '/label', F.fieldLabel));
      put(o, 'value', str(ctx, r.value, rp + '/value', F.fieldValue));
      put(o, 'href', str(ctx, r.href, rp + '/href', F.fieldHref));
      return o;
    });
    put(out, 'linksLabel', str(ctx, b.linksLabel, path + '/linksLabel', F.linksLabel));
    out.links = rowsOf(ctx, b.links, path + '/links', F.links, function (r, rp) {
      checkKeys(ctx, r, ['label', 'url'], rp);
      var o = {};
      put(o, 'label', str(ctx, r.label, rp + '/label', F.linkLabel));
      put(o, 'url', str(ctx, r.url, rp + '/url', F.linkUrl));
      return o;
    });
    return out;
  }
  function canonTimelineSection(ctx, b, path) {
    var F = FIELDS.timeline;
    checkKeys(ctx, b, ['type', 'heading', 'kind', 'items'], path);
    var out = { type: 'timeline' };
    put(out, 'heading', str(ctx, b.heading, path + '/heading', F.heading));
    put(out, 'kind', str(ctx, b.kind, path + '/kind', F.kind));
    out.items = rowsOf(ctx, b.items, path + '/items', F.items, function (r, rp) {
      checkKeys(ctx, r, ['date', 'text'], rp);
      var o = {};
      put(o, 'date', str(ctx, r.date, rp + '/date', F.date));
      put(o, 'text', str(ctx, r.text, rp + '/text', F.text));
      return o;
    });
    return out;
  }
  function canonListSection(ctx, b, path) {
    var F = FIELDS.list;
    checkKeys(ctx, b, ['type', 'heading', 'items'], path);
    var out = { type: 'list' };
    put(out, 'heading', str(ctx, b.heading, path + '/heading', F.heading));
    out.items = strList(ctx, b.items, path + '/items', F.items);
    return out;
  }
  // a text section: heading + paragraphs; `empty: true` iff it has no paragraph (like an empty group)
  function canonTextSection(ctx, b, path, col) {
    var F = FIELDS.text;
    checkKeys(ctx, b, ['type', 'heading', 'paragraphs', 'empty'], path);
    var out = { type: 'text' };
    put(out, 'heading', str(ctx, b.heading, path + '/heading', F.heading));
    out.paragraphs = strList(ctx, b.paragraphs, path + '/paragraphs', F.paragraphs);
    if (b.empty !== undefined && typeof b.empty !== 'boolean') ctx.err(path + '/empty', 'type', 'empty 값은 true 여야 합니다.');
    if (col && col.textMin && Array.isArray(b.paragraphs) && b.paragraphs.length < col.textMin) {
      ctx.err(path + '/paragraphs', 'too_few', '본문을 한 문단 이상 적어 주세요.');
    }
    if (!out.paragraphs.length && (!Array.isArray(b.paragraphs) || !b.paragraphs.length)) out.empty = true;
    return out;
  }
  function canonContact(ctx, b, path) {
    var F = FIELDS.contact;
    checkKeys(ctx, b, ['type', 'heading', 'person', 'locationsHeading', 'locations'], path);
    var out = { type: 'contact' };
    put(out, 'heading', str(ctx, b.heading, path + '/heading', F.heading));
    if (!isObj(b.person)) ctx.err(path + '/person', b.person === undefined ? 'required' : 'type', '연락처의 이름 · 소속 · 전화 · 이메일이 없습니다.');
    else {
      var pp = path + '/person', per = {};
      var PK = ['name', 'affiliation', 'phone', 'email', 'emailNote', 'phoneHref', 'emailHref'];
      checkKeys(ctx, b.person, PK, pp);
      PK.forEach(function (k) { put(per, k, str(ctx, b.person[k], pp + '/' + k, F[k])); });
      out.person = per;
    }
    put(out, 'locationsHeading', str(ctx, b.locationsHeading, path + '/locationsHeading', F.locationsHeading));
    out.locations = rowsOf(ctx, b.locations, path + '/locations', F.locations, function (l, lp) {
      checkKeys(ctx, l, ['campus', 'address', 'rooms'], lp);
      var o = {};
      put(o, 'campus', str(ctx, l.campus, lp + '/campus', F.campus));
      put(o, 'address', str(ctx, l.address, lp + '/address', F.address));
      o.rooms = rowsOf(ctx, l.rooms, lp + '/rooms', F.rooms, function (r, rp) {
        checkKeys(ctx, r, ['label', 'value'], rp);
        var q = {};
        put(q, 'label', str(ctx, r.label, rp + '/label', F.roomLabel));
        put(q, 'value', str(ctx, r.value, rp + '/value', F.roomValue));
        return q;
      });
      return o;
    });
    return out;
  }
  var SECTION_FN = { profile: canonProfile, timeline: canonTimelineSection, list: canonListSection, text: canonTextSection, contact: canonContact };
  var SECTION_KO = { profile: '프로필', timeline: '기간 목록', list: '목록', text: '글', contact: '연락처' };
  // a page section (an item of a 'blocks' collection): one of the block types its collection allows
  function canonSection(ctx, b, path, col) {
    if (!isObj(b)) { ctx.err(path, 'type', '묶음(block)의 형식이 틀립니다.'); return undefined; }
    var allowed = col && col.sections ? col.sections : Object.keys(SECTION_FN);
    if (typeof b.type !== 'string' || allowed.indexOf(b.type) < 0 || !SECTION_FN[b.type]) {
      ctx.err(path + '/type', 'structure', '이 화면에 넣을 수 없는 묶음 종류(type)입니다.');
      return undefined;
    }
    return SECTION_FN[b.type](ctx, b, path, col);
  }

  var ITEM_FN = {
    member: canonMember, event: canonEvent, notice: canonNotice, paper: canonPaper, patent: canonPatent,
    conference: canonConference, project: canonProject, history: canonHistoryEntry,
    equipment: canonEquipment, topic: canonTopic, recruit: canonRecruit, section: canonSection
  };

  // ------------------------------------------------------------------ years and sort keys
  function parseYmd(s) { // "2024.11.20~23" -> [2024, 11, 20]; "2024.10" -> [2024, 10, 0]
    var m = /^(\d{4})\.\s*(\d{1,2})(?:\.\s*(\d{1,2}))?/.exec(s || '');
    if (m) return [Number(m[1]), Number(m[2]), m[3] ? Number(m[3]) : 0];
    m = /^(\d{4})/.exec(s || '');
    return m ? [Number(m[1]), 0, 0] : null;
  }
  var LONG_MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  function monthIndex(name) {
    var n = String(name).toLowerCase();
    for (var i = 0; i < 12; i++) if (LONG_MONTHS[i] === n || LONG_MONTHS[i].slice(0, 3) === n) return i + 1;
    return 0;
  }

  // The year an item belongs to (for grouping and the year-label check).
  function yearOf(id, item) {
    if (!isObj(item)) return null;
    var m;
    switch (id) {
      case 'papers': case 'conferences':
        return (typeof item.year === 'number' && Number.isInteger(item.year)) ? item.year : null;
      case 'patents':
        m = /\b(?:19|20)\d{2}\b/.exec(typeof item.date === 'string' ? item.date : '');
        return m ? Number(m[0]) : null;
      case 'projects':
        m = /^(\d{4})/.exec(typeof item.period === 'string' ? item.period : '');
        return m ? Number(m[1]) : null;
      case 'history': case 'events':
        m = /^(\d{4})/.exec(typeof item.date === 'string' ? item.date : '');
        return m ? Number(m[1]) : null;
      default:
        return null;
    }
  }

  // Sort key, newest first. null = no key (skipped when placing).
  function sortKey(id, item) {
    if (!isObj(item)) return null;
    var y, m;
    switch (id) {
      case 'papers':
        y = yearOf(id, item);
        if (y === null) return null;
        m = PAPER_DATE_RE.test(item.date || '') ? /^(\d{1,2}) ([A-Z]{3}) \d{4}$/.exec(item.date) : null;
        return m ? [y, MONTHS[m[2]], Number(m[1])] : [y, 0, 0];
      case 'conferences':
        y = yearOf(id, item);
        return y === null ? null : [y, 0, 0];
      case 'patents': {
        var d = typeof item.date === 'string' ? item.date : '';
        m = /^(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})/.exec(d);
        if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
        m = /^(\d{1,2})\s+([A-Za-z]+)\.?\s+(\d{4})$/.exec(d);
        if (m && monthIndex(m[2])) return [Number(m[3]), monthIndex(m[2]), Number(m[1])];
        y = yearOf(id, item);
        return y === null ? null : [y, 0, 0];
      }
      case 'projects':
        m = /^(\d{4})\.(\d{2})\./.exec(typeof item.period === 'string' ? item.period : '');
        return m ? [Number(m[1]), Number(m[2]), 0] : null;
      case 'events': case 'history':
        return parseYmd(typeof item.date === 'string' ? item.date : '');
      default:
        return null;
    }
  }
  function compareKeys(a, b) {
    for (var i = 0; i < Math.max(a.length, b.length); i++) {
      var x = a[i] || 0, y = b[i] || 0;
      if (x !== y) return x < y ? -1 : 1;
    }
    return 0;
  }
  // Index before the first item whose key is <= own key (top of an equal-key run); items without a key are skipped.
  function insertIndex(id, list, item) {
    var own = sortKey(id, item);
    if (!own) return list.length;
    for (var i = 0; i < list.length; i++) {
      var k = sortKey(id, list[i]);
      if (k && compareKeys(k, own) <= 0) return i;
    }
    return list.length;
  }

  // ------------------------------------------------------------------ blocks and groups
  function canonGroups(ctx, groups, path, col, labels) {
    var out = [];
    if (!Array.isArray(groups)) { ctx.err(path, 'type', '그룹 목록의 형식이 틀립니다.'); return out; }
    if (groups.length > LIMITS.groupsPerBlock) ctx.err(path, 'too_many', '그룹은 한 묶음에 ' + LIMITS.groupsPerBlock + '개까지 만들 수 있습니다.');
    var listKey = col.list, itemFn = ITEM_FN[col.item];
    groups.forEach(function (g, gi) {
      var gp = path + '/' + gi;
      if (!isObj(g)) { ctx.err(gp, 'type', '그룹의 형식이 틀립니다.'); return; }
      checkKeys(ctx, g, ['label', listKey, 'empty'], gp);
      var label = str(ctx, g.label, gp + '/label', FIELDS.group.label);
      if (typeof label === 'string') {
        if (OTHER_DIGIT_RE.test(label)) ctx.err(gp + '/label', 'format', '그룹 이름에는 0–9 이외의 숫자 문자를 쓸 수 없습니다.');
        if (label === '__proto__') ctx.err(gp + '/label', 'format', '쓸 수 없는 그룹 이름입니다.');
        if (Object.prototype.hasOwnProperty.call(labels, label)) ctx.err(gp + '/label', 'duplicate', '같은 이름의 그룹이 이미 있습니다.');
        else labels[label] = gp;
      }
      if (g.empty !== undefined && typeof g.empty !== 'boolean') ctx.err(gp + '/empty', 'type', '그룹의 empty 값은 true 여야 합니다.');
      var list = g[listKey];
      if (list === undefined || list === null) list = [];
      var items = [];
      if (!Array.isArray(list)) ctx.err(gp + '/' + listKey, 'type', '그룹의 항목 목록 형식이 틀립니다.');
      else {
        if (list.length > LIMITS.itemsPerGroup) ctx.err(gp + '/' + listKey, 'too_many', '한 그룹에는 항목을 ' + LIMITS.itemsPerGroup + '개까지 넣을 수 있습니다.');
        ctx.items += list.length;
        list.forEach(function (it, ii) {
          var ip = gp + '/' + listKey + '/' + ii;
          var c = itemFn(ctx, it, ip, col);
          if (c === undefined) return;
          if (col.grouping === 'year' && typeof label === 'string' && isYearLabel(label)) {
            var y = yearOf(col.id, c);
            if (y !== Number(label) && (col.id !== 'papers' && col.id !== 'conferences' || typeof c.year === 'number')) {
              var field = col.id === 'patents' ? '/date' : col.id === 'projects' ? '/period' : '/year';
              ctx.err(ip + field, 'mismatch', '연도가 그룹 이름과 맞지 않습니다 (그룹: ' + label + ', 연도: ' + (y === null ? '없음' : y) + ').');
            }
          }
          items.push(c);
        });
      }
      var o = { label: typeof label === 'string' ? label : '' };
      o[listKey] = items;
      if (!items.length && Array.isArray(list) && !list.length) o.empty = true;
      out.push(o);
    });
    return out;
  }

  function blockBase(ctx, b, bp, col, allowed) {
    if (!isObj(b)) { ctx.err(bp, 'type', '묶음(block)의 형식이 틀립니다.'); return false; }
    checkKeys(ctx, b, allowed, bp);
    if (b.type !== col.type) ctx.err(bp + '/type', 'structure', '묶음 종류(type)는 ‘' + col.type + '’여야 합니다.');
    return true;
  }

  function canonGroupedBlocks(ctx, blocks, col) {
    // papers, patents, conferences, projects: exactly one block {type, groups}
    if (blocks.length !== 1) { ctx.err('', 'structure', col.ko + ' 목록은 묶음(block) 1개여야 합니다.'); return null; }
    var b = blocks[0];
    if (!blockBase(ctx, b, '/0', col, ['type', 'groups'])) return null;
    var groups = canonGroups(ctx, b.groups, '/0/groups', col, Object.create(null));
    if (col.id === 'projects' && SCHEMA_COMPAT === 1 && !ctx.errors.length && !projectsDoorOk(groups)) {
      ctx.err('/0/groups', 'structure', PROJECTS_DOOR_MSG);
    }
    return [{ type: col.type, groups: groups }];
  }

  // SCHEMA_COMPAT 1 only: the old app.js put one project picture in the home photo reel: the project whose image is
  // assets/project_0.png, otherwise the first project. So there had to be a project, and that picture had to exist.
  // (Since compat 2 the reel falls back to another project picture, then to an equipment photo.)
  var PROJECTS_DOOR_MSG = '홈 화면 사진 묶음에 쓸 과제 그림이 필요합니다 (맨 위 과제에 대표 그림을 넣거나, project_0 그림이 있는 과제를 남겨 두세요).';
  function projectsDoorOk(groups) {
    var all = [];
    (groups || []).forEach(function (g) { if (isObj(g) && Array.isArray(g.items)) all = all.concat(g.items); });
    if (!all.length) return false;
    for (var i = 0; i < all.length; i++) if (isObj(all[i]) && all[i].image === 'assets/project_0.png') return true;
    return isObj(all[0]) && typeof all[0].image === 'string' && all[0].image !== '';
  }

  function canonPeopleBlocks(ctx, blocks, col) {
    var expect = col.id === 'students' ? col.blocks.map(function (x) { return x.heading; }) : [undefined];
    if (blocks.length !== expect.length) {
      ctx.err('', 'structure', col.id === 'students'
        ? '재학생 목록은 Postgraduate(대학원생) · Undergraduate(학부생) 두 묶음이어야 합니다.'
        : '졸업생 목록은 묶음(block) 1개여야 합니다.');
      return null;
    }
    var labels = Object.create(null), out = [];
    blocks.forEach(function (b, bi) {
      var bp = '/' + bi;
      if (!blockBase(ctx, b, bp, col, ['type', 'heading', 'groups'])) return;
      if (b.heading !== expect[bi]) {
        ctx.err(bp + '/heading', 'structure', expect[bi] === undefined
          ? '졸업생 묶음에는 제목(heading)이 없습니다.'
          : (bi + 1) + '번째 묶음의 제목은 ‘' + expect[bi] + '’로 정해져 있습니다.');
      }
      var o = { type: col.type };
      if (expect[bi] !== undefined) o.heading = expect[bi];
      o.groups = canonGroups(ctx, b.groups, bp + '/groups', col, labels);
      out.push(o);
    });
    return out;
  }

  function canonEventsBlocks(ctx, blocks, col) {
    if (blocks.length !== 1) { ctx.err('', 'structure', '이벤트 목록은 묶음(block) 1개여야 합니다.'); return null; }
    var b = blocks[0];
    if (!blockBase(ctx, b, '/0', col, ['type', 'items'])) return null;
    var items = flatItems(ctx, b.items, '/0/items', col);
    // SCHEMA_COMPAT 1 only (eventsMin 2); since compat 2 there is no minimum
    if (items.length < LIMITS.eventsMin) ctx.err('/0/items', 'structure', '이벤트는 ' + LIMITS.eventsMin + '개 이상 있어야 합니다 (홈 화면 사진 묶음에 쓰입니다).');
    return [{ type: col.type, items: items }];
  }

  function canonNoticeBlocks(ctx, blocks, col) {
    if (blocks.length !== 1) { ctx.err('', 'structure', '공지 목록은 묶음(block) 1개여야 합니다.'); return null; }
    var b = blocks[0];
    if (!blockBase(ctx, b, '/0', col, ['type', 'heading', 'items'])) return null;
    if (b.heading !== col.heading) ctx.err('/0/heading', 'structure', '공지 묶음의 제목은 ‘Notice’로 정해져 있습니다.');
    var F = FIELDS.notice.text;
    if (Array.isArray(b.items) && b.items.length > F.maxItems) ctx.err('/0/items', 'too_many', '공지는 ' + F.maxItems + '개까지 넣을 수 있습니다.');
    return [{ type: col.type, heading: col.heading, items: flatItems(ctx, b.items, '/0/items', col) }];
  }

  function canonHistoryBlocks(ctx, blocks, col) {
    var seen = {}, out = [];
    if (blocks.length > LIMITS.groupsPerBlock * 2) ctx.err('', 'too_many', '연도 묶음이 너무 많습니다.');
    blocks.forEach(function (b, bi) {
      var bp = '/' + bi;
      if (!blockBase(ctx, b, bp, col, ['type', 'heading', 'kind', 'items'])) return;
      var heading = b.heading;
      if (typeof heading !== 'string' || !YEAR_LABEL_RE.test(heading)) {
        ctx.err(bp + '/heading', 'format', '연혁 묶음의 제목은 연도 4자리입니다.');
      } else if (seen[heading]) {
        ctx.err(bp + '/heading', 'duplicate', '같은 연도 묶음이 이미 있습니다.');
      } else seen[heading] = true;
      if (b.kind !== undefined && b.kind !== col.kind) ctx.err(bp + '/kind', 'structure', '연혁 묶음의 kind는 ‘history’입니다.');
      var items = flatItems(ctx, b.items, bp + '/items', col);
      if (Array.isArray(b.items) && !b.items.length) ctx.err(bp + '/items', 'structure', '빈 연도 묶음은 지워 주세요.');
      if (typeof heading === 'string') {
        items.forEach(function (it, ii) {
          if (typeof it.date === 'string' && it.date.slice(0, 4) !== heading) {
            ctx.err(bp + '/items/' + ii + '/date', 'mismatch', '날짜의 연도가 묶음과 맞지 않습니다 (묶음: ' + heading + ', 날짜: ' + it.date + ').');
          }
        });
      }
      out.push({ type: col.type, heading: typeof heading === 'string' ? heading : '', kind: col.kind, items: items });
    });
    return out;
  }

  function flatItems(ctx, list, path, col) {
    var out = [];
    if (list === undefined || list === null) list = [];
    if (!Array.isArray(list)) { ctx.err(path, 'type', '항목 목록의 형식이 틀립니다.'); return out; }
    if (list.length > LIMITS.itemsPerGroup) ctx.err(path, 'too_many', '한 묶음에는 항목을 ' + LIMITS.itemsPerGroup + '개까지 넣을 수 있습니다.');
    ctx.items += list.length;
    var fn = ITEM_FN[col.item];
    list.forEach(function (it, i) {
      var c = fn(ctx, it, path + '/' + i, col);
      if (c !== undefined) out.push(c);
    });
    return out;
  }

  // ---- 2026-12-18 block rules (DESIGN 4.13)
  function countRange(ctx, n, path, col, what) {
    if (col.min && n < col.min) ctx.err(path, 'too_few', josa(what, '은', '는') + ' ' + col.min + '개 이상 있어야 합니다.');
    if (col.max && n > col.max) ctx.err(path, 'too_many', josa(what, '은', '는') + ' ' + col.max + '개까지 넣을 수 있습니다.');
  }
  function oneBlock(ctx, blocks, col) {
    if (blocks.length !== 1) { ctx.err('', 'structure', col.ko + ' 목록은 묶음(block) 1개여야 합니다.'); return null; }
    return blocks[0];
  }
  function fixedHeading(ctx, b, col) {
    if (b.heading !== col.heading) ctx.err('/0/heading', 'structure', col.ko + ' 묶음의 제목은 ‘' + col.heading + '’로 정해져 있습니다.');
  }
  function canonTopicsBlocks(ctx, blocks, col) {
    var b = oneBlock(ctx, blocks, col);
    if (!b || !blockBase(ctx, b, '/0', col, ['type', 'heading', 'items'])) return null;
    fixedHeading(ctx, b, col);
    var items = flatItems(ctx, b.items, '/0/items', col);
    if (Array.isArray(b.items)) countRange(ctx, b.items.length, '/0/items', col, '연구 분야');
    return [{ type: col.type, heading: col.heading, items: items }];
  }
  function canonRecruitBlocks(ctx, blocks, col) {
    var b = oneBlock(ctx, blocks, col);
    if (!b || !blockBase(ctx, b, '/0', col, ['type', 'heading', 'groups'])) return null;
    fixedHeading(ctx, b, col);
    var cards = flatItems(ctx, b.groups, '/0/groups', col);
    if (Array.isArray(b.groups)) countRange(ctx, b.groups.length, '/0/groups', col, '모집 안내 카드');
    return [{ type: col.type, heading: col.heading, groups: cards }];
  }
  function canonSelectedBlocks(ctx, blocks, col) {
    var b = oneBlock(ctx, blocks, col);
    if (!b || !blockBase(ctx, b, '/0', col, ['type', 'heading', 'groups'])) return null;
    fixedHeading(ctx, b, col);
    if (!Array.isArray(b.groups) || b.groups.length !== 1 || !isObj(b.groups[0])) {
      ctx.err('/0/groups', 'structure', '대표 논문은 이름 없는 그룹 1개에 들어 있어야 합니다.');
      return null;
    }
    var g = b.groups[0];
    checkKeys(ctx, g, ['items', 'empty'], '/0/groups/0');
    if (g.empty !== undefined && typeof g.empty !== 'boolean') ctx.err('/0/groups/0/empty', 'type', '그룹의 empty 값은 true 여야 합니다.');
    var items = flatItems(ctx, g.items, '/0/groups/0/items', col);
    if (Array.isArray(g.items)) countRange(ctx, g.items.length, '/0/groups/0/items', col, '대표 논문');
    var og = { items: items };
    if (!items.length && (!Array.isArray(g.items) || !g.items.length)) og.empty = true;
    return [{ type: col.type, heading: col.heading, groups: [og] }];
  }
  function canonSectionBlocks(ctx, blocks, col) {
    if (col.single && blocks.length !== 1) { ctx.err('', 'structure', josa(col.ko, '은', '는') + ' 묶음(block) 1개여야 합니다.'); return null; }
    if (col.max && blocks.length > col.max) ctx.err('', 'too_many', col.ko + ' 묶음은 ' + col.max + '개까지 만들 수 있습니다.');
    if (col.first && !blocks.length) ctx.err('', 'structure', SECTION_KO[col.first] + ' 묶음이 있어야 합니다.');
    var out = [];
    blocks.forEach(function (b, bi) {
      var c = canonSection(ctx, b, '/' + bi, col);
      if (c === undefined) return;
      if (col.first && bi === 0 && c.type !== col.first) ctx.err('/0/type', 'structure', '맨 앞 묶음은 ' + SECTION_KO[col.first] + '이어야 합니다.');
      if (col.first && bi > 0 && c.type === col.first) ctx.err('/' + bi + '/type', 'structure', SECTION_KO[col.first] + ' 묶음은 하나만 있을 수 있습니다.');
      ctx.items++;
      out.push(c);
    });
    return out;
  }

  // canonicalize(id, blocks) -> {blocks, errors}. blocks is null when there are errors.
  function canonicalize(id, blocks) {
    var ctx = new Ctx();
    var col = BY_ID[id];
    if (!col) { ctx.err('', 'structure', '알 수 없는 콘텐츠 종류입니다.'); return { blocks: null, errors: ctx.errors }; }
    if (!Array.isArray(blocks)) { ctx.err('', 'type', '묶음(block) 목록이 배열이 아닙니다.'); return { blocks: null, errors: ctx.errors }; }
    var out;
    switch (col.item) {
      case 'member': out = canonPeopleBlocks(ctx, blocks, col); break;
      case 'event': out = canonEventsBlocks(ctx, blocks, col); break;
      case 'notice': out = canonNoticeBlocks(ctx, blocks, col); break;
      case 'history': out = canonHistoryBlocks(ctx, blocks, col); break;
      case 'topic': out = canonTopicsBlocks(ctx, blocks, col); break;
      case 'recruit': out = canonRecruitBlocks(ctx, blocks, col); break;
      case 'section': out = canonSectionBlocks(ctx, blocks, col); break;
      default: out = col.shape === 'group' ? canonSelectedBlocks(ctx, blocks, col) : canonGroupedBlocks(ctx, blocks, col);
    }
    if (ctx.items > LIMITS.itemsPerCollection) ctx.err('', 'too_many', col.ko + ' 항목은 ' + LIMITS.itemsPerCollection + '개까지 넣을 수 있습니다.');
    return { blocks: ctx.errors.length ? null : out, errors: ctx.errors };
  }

  // Validates one item outside a collection (admin UI sheet). Paths are relative to the item ('/parts/title').
  function validateItem(id, item) {
    var col = BY_ID[id];
    if (!col) return [{ path: '', code: 'structure', message: '알 수 없는 콘텐츠 종류입니다.' }];
    var ctx = new Ctx();
    var c = ITEM_FN[col.item](ctx, item, '', col);
    return ctx.errors.length ? ctx.errors : (c === undefined ? [{ path: '', code: 'type', message: '항목의 형식이 틀립니다.' }] : []);
  }
  // The item in canonical key order (what canonicalize() would store), or null when it is not valid.
  // The admin keys its operations by JSON text, so items enter them in this form.
  function canonItem(id, item) {
    var col = BY_ID[id];
    if (!col) return null;
    var ctx = new Ctx();
    var c = ITEM_FN[col.item](ctx, item, '', col);
    return ctx.errors.length || c === undefined ? null : c;
  }

  // ------------------------------------------------------------------ derived data
  // Flat list of items: {item, path, block, group, index, label}. Notice items are strings.
  function itemsOf(id, blocks) {
    var col = BY_ID[id], out = [];
    if (!col || !Array.isArray(blocks)) return out;
    if (col.shape === 'blocks') { // every block is an item (a page section)
      blocks.forEach(function (b, bi) { out.push({ item: b, path: '/' + bi, block: bi, group: null, index: bi, label: null }); });
      return out;
    }
    if (col.shape === 'cards') { // the list `groups` of the block holds the items (recruit cards)
      blocks.forEach(function (b, bi) {
        if (!isObj(b) || !Array.isArray(b.groups)) return;
        b.groups.forEach(function (it, ii) { out.push({ item: it, path: '/' + bi + '/groups/' + ii, block: bi, group: null, index: ii, label: null }); });
      });
      return out;
    }
    blocks.forEach(function (b, bi) {
      if (!isObj(b)) return;
      if (Array.isArray(b.groups)) {
        b.groups.forEach(function (g, gi) {
          var list = isObj(g) ? g[col.list] : null;
          if (!Array.isArray(list)) return;
          list.forEach(function (it, ii) {
            out.push({ item: it, path: '/' + bi + '/groups/' + gi + '/' + col.list + '/' + ii, block: bi, group: gi, index: ii, label: g.label });
          });
        });
      } else if (Array.isArray(b.items)) {
        b.items.forEach(function (it, ii) {
          out.push({ item: it, path: '/' + bi + '/items/' + ii, block: bi, group: null, index: ii, label: b.heading === undefined ? null : b.heading });
        });
      }
    });
    return out;
  }

  // The meta.counts keys owned by one collection, with the formulas of tools/build_data.py.
  function countsFor(id, blocks) {
    var groups = [];
    (blocks || []).forEach(function (b) { if (isObj(b) && Array.isArray(b.groups)) groups = groups.concat(b.groups); });
    function lenOf(g, k) { return isObj(g) && Array.isArray(g[k]) ? g[k].length : 0; }
    function sum(k) { return groups.reduce(function (n, g) { return n + lenOf(g, k); }, 0); }
    switch (id) {
      case 'papers': {
        var first = isObj(blocks[0]) && Array.isArray(blocks[0].groups) ? blocks[0].groups : [];
        var byGroup = Object.create(null);
        first.forEach(function (g) { byGroup[g.label] = lenOf(g, 'items'); });
        return {
          papers: sum('items'),
          papersByGroup: byGroup,
          papersSince2022: first.reduce(function (n, g) {
            return n + (DIGITS_RE.test(g.label) && parseInt(g.label, 10) >= 2022 ? lenOf(g, 'items') : 0);
          }, 0),
          papersWithDoi: first.reduce(function (n, g) {
            return n + (isObj(g) && Array.isArray(g.items) ? g.items.filter(function (it) { return isObj(it) && 'doi' in it; }).length : 0);
          }, 0)
        };
      }
      case 'patents': return { patents: sum('items') };
      case 'conferences': return { conferences: sum('items') };
      case 'projects': return { projects: sum('items') };
      case 'students': {
        var by = Object.create(null);
        groups.forEach(function (g) { by[g.label] = lenOf(g, 'members'); });
        return { members: sum('members'), membersByGroup: by };
      }
      case 'alumni': return { alumni: sum('members') };
      case 'events': return { events: isObj(blocks[0]) && Array.isArray(blocks[0].items) ? blocks[0].items.length : 0 };
      case 'history': return { historyEntries: (blocks || []).reduce(function (n, b) { return n + (isObj(b) && Array.isArray(b.items) ? b.items.length : 0); }, 0) };
      case 'equipment': return { equipment: sum('items') };
      case 'topics': return { topics: isObj(blocks[0]) && Array.isArray(blocks[0].items) ? blocks[0].items.length : 0 };
      case 'selected': return { selectedPapers: sum('items') };
      default: return {};
    }
  }

  // Uploaded media paths (media/yyyy/hex.ext) referenced by photo/image fields, in first-seen order.
  function mediaRefs(blocks) {
    var seen = {}, out = [];
    (function walk(v) {
      if (Array.isArray(v)) { v.forEach(walk); return; }
      if (!isObj(v)) return;
      Object.keys(v).forEach(function (k) {
        var x = v[k];
        if ((k === 'photo' || k === 'image') && isMediaPath(x)) {
          if (!seen[x]) { seen[x] = true; out.push(x); }
        } else if (typeof x === 'object') walk(x);
      });
    }(blocks));
    return out;
  }

  // Multiset diff of the canonical item strings: {added, removed, items}.
  function diffStats(id, oldBlocks, newBlocks) {
    var bag = {}, removed = 0, added = 0;
    var olds = itemsOf(id, oldBlocks || []), news = itemsOf(id, newBlocks || []);
    olds.forEach(function (x) { var k = JSON.stringify(x.item); bag[k] = (bag[k] || 0) + 1; });
    news.forEach(function (x) {
      var k = JSON.stringify(x.item);
      if (bag[k]) bag[k]--; else added++;
    });
    Object.keys(bag).forEach(function (k) { removed += bag[k]; });
    return { added: added, removed: removed, items: news.length };
  }

  // ------------------------------------------------------------------ citations (DESIGN 4.6.1)
  var CITE_KEYS = { paper: ['authors', 'title', 'venue'], conference: ['authors', 'title', 'event'], patent: ['inventors', 'title'] };
  function composeCitation(kind, parts, tail) {
    var keys = CITE_KEYS[kind];
    if (!keys) throw new Error('unknown citation kind: ' + kind);
    parts = parts || {};
    var bits = [];
    keys.forEach(function (k) { if (parts[k]) bits.push(parts[k]); });
    if (tail) bits.push(tail);
    return bits.join(', ');
  }
  // {mode: 'standard' | 'manual', parts, tail}. Standard = text is the composed prefix, optionally followed by ', ' + tail.
  function splitCitation(kind, item) {
    var parts = isObj(item) && isObj(item.parts) ? item.parts : {};
    var text = isObj(item) && typeof item.text === 'string' ? item.text : '';
    var prefix = composeCitation(kind, parts, '');
    var copy = {};
    CITE_KEYS[kind].forEach(function (k) { if (parts[k] !== undefined) copy[k] = parts[k]; });
    if (prefix && text === prefix) return { mode: 'standard', parts: copy, tail: '' };
    if (kind !== 'patent' && prefix && text.indexOf(prefix + ', ') === 0) {
      return { mode: 'standard', parts: copy, tail: text.slice(prefix.length + 2) };
    }
    return { mode: 'manual', parts: copy, tail: '' };
  }

  // ------------------------------------------------------------------ placement (DESIGN 4.6.2 and per collection)
  // groupFor(id, item, blocks) -> {block, label, index, insertAt}; index -1 means the group must be created at insertAt.
  function groupFor(id, item, blocks) {
    var col = BY_ID[id];
    if (!col) return null;
    if (col.item === 'history') {
      var y = yearOf(id, item), heading = y === null ? null : String(y);
      var at = -1, ins = Array.isArray(blocks) ? blocks.length : 0;
      (blocks || []).forEach(function (b, bi) {
        if (at < 0 && isObj(b) && b.heading === heading) at = bi;
      });
      if (at < 0 && heading !== null) {
        for (var i = 0; i < (blocks || []).length; i++) {
          var h = blocks[i] && blocks[i].heading;
          if (isYearLabel(h) && Number(h) < y) { ins = i; break; }
        }
      }
      return { block: at, label: heading, index: at, insertAt: at < 0 ? ins : at };
    }
    if (col.grouping !== 'year') return null;
    var groups = isObj(blocks && blocks[0]) && Array.isArray(blocks[0].groups) ? blocks[0].groups : [];
    var year = yearOf(id, item);
    var label = year === null ? null : String(year);
    var idx = -1, gi;
    if (label !== null) for (gi = 0; gi < groups.length; gi++) if (groups[gi].label === label) { idx = gi; break; }
    if (idx >= 0) return { block: 0, label: label, index: idx, insertAt: idx };
    var useYear = label !== null && (!col.before || year >= LIMITS.historyFrom);
    if (useYear) {
      var insertAt = groups.length;
      for (gi = 0; gi < groups.length; gi++) {
        var l = groups[gi].label;
        if (!isYearLabel(l) || Number(l) < year) { insertAt = gi; break; }
      }
      return { block: 0, label: label, index: -1, insertAt: insertAt };
    }
    // year <= 2021 (or unknown): the first non-year group whose label contains "Before"
    for (gi = 0; gi < groups.length; gi++) {
      if (!isYearLabel(groups[gi].label) && String(groups[gi].label).indexOf('Before') >= 0) return { block: 0, label: groups[gi].label, index: gi, insertAt: gi };
    }
    if (!col.before) return { block: 0, label: groups.length ? groups[0].label : null, index: groups.length ? 0 : -1, insertAt: 0 };
    return { block: 0, label: col.before, index: -1, insertAt: groups.length };
  }

  // placeItem(id, blocks, item, opts) -> {block, group, index, newGroup}
  //   newGroup: null, or {index, label, value}: insert value at blocks[block].groups[index]
  //   (history: at blocks[index]) before inserting the item.
  //   students/alumni: opts {block, group} (indexes) choose the group; the member goes to its end.
  //   notice: a new notice goes to the top.
  function placeItem(id, blocks, item, opts) {
    var col = BY_ID[id];
    if (!col) return null;
    opts = opts || {};
    var list;
    if (col.free && col.item !== 'member') { // equipment: the group opts {block, group} names, at its end
      var eb = opts.block || 0, eg = opts.group || 0;
      var eGroup = blocks[eb] && blocks[eb].groups && blocks[eb].groups[eg];
      return { block: eb, group: eg, index: eGroup && Array.isArray(eGroup[col.list]) ? eGroup[col.list].length : 0, newGroup: null };
    }
    if (col.shape === 'blocks') return { block: null, group: null, index: Array.isArray(blocks) ? blocks.length : 0, newGroup: null };
    if (col.shape === 'cards') {
      return { block: 0, group: null, index: blocks[0] && Array.isArray(blocks[0].groups) ? blocks[0].groups.length : 0, newGroup: null, list: 'groups' };
    }
    if (col.shape === 'group') {
      var sg = blocks[0] && blocks[0].groups && blocks[0].groups[0];
      return { block: 0, group: 0, index: sg && Array.isArray(sg.items) ? sg.items.length : 0, newGroup: null };
    }
    if (col.item === 'topic') return { block: 0, group: null, index: blocks[0] && Array.isArray(blocks[0].items) ? blocks[0].items.length : 0, newGroup: null };
    switch (col.item) {
      case 'member': {
        var bi = opts.block || 0, gi = opts.group || 0;
        var g = blocks[bi] && blocks[bi].groups && blocks[bi].groups[gi];
        return { block: bi, group: gi, index: g && Array.isArray(g.members) ? g.members.length : 0, newGroup: null };
      }
      case 'notice':
        return { block: 0, group: null, index: 0, newGroup: null };
      case 'event':
        list = blocks[0] && Array.isArray(blocks[0].items) ? blocks[0].items : [];
        return { block: 0, group: null, index: insertIndex(id, list, item), newGroup: null };
      case 'history': {
        var h = groupFor(id, item, blocks);
        if (h.index >= 0) return { block: h.index, group: null, index: insertIndex(id, blocks[h.index].items || [], item), newGroup: null };
        return { block: h.insertAt, group: null, index: 0,
          newGroup: { index: h.insertAt, label: h.label, value: { type: col.type, heading: h.label, kind: col.kind, items: [] } } };
      }
      default: {
        var r = groupFor(id, item, blocks);
        if (r.index >= 0) {
          var grp = blocks[0].groups[r.index];
          return { block: 0, group: r.index, index: insertIndex(id, Array.isArray(grp.items) ? grp.items : [], item), newGroup: null };
        }
        return { block: 0, group: r.insertAt, index: 0, newGroup: { index: r.insertAt, label: r.label, value: { label: r.label, items: [] } } };
      }
    }
  }

  // Returns a copy of blocks with the item inserted where placeItem says (empty flags fixed).
  function insertItem(id, blocks, item, opts) {
    var col = BY_ID[id];
    var copy = JSON.parse(JSON.stringify(blocks));
    var p = placeItem(id, copy, item, opts);
    if (p.newGroup) {
      if (col.item === 'history') copy.splice(p.newGroup.index, 0, p.newGroup.value);
      else copy[p.block].groups.splice(p.newGroup.index, 0, p.newGroup.value);
    }
    if (p.block === null) copy.splice(p.index, 0, item); // a page section
    else if (p.list === 'groups') copy[p.block].groups.splice(p.index, 0, item); // a recruit card
    else if (p.group === null) copy[p.block].items.splice(p.index, 0, item);
    else {
      var g = copy[p.block].groups[p.group];
      g[col.list].splice(p.index, 0, item);
      delete g.empty;
    }
    return { blocks: copy, place: p };
  }

  // The block types of a collection's slot ('profile|timeline|list' -> three) and its blocks among a page's blocks.
  function typesOf(col) { return String(col.type).split('|'); }
  function slotBlocks(id, pageBlocks) {
    var col = BY_ID[id];
    if (!col || !Array.isArray(pageBlocks)) return [];
    var types = typesOf(col);
    return pageBlocks.filter(function (b) { return isObj(b) && types.indexOf(b.type) >= 0; });
  }

  return {
    SCHEMA_VERSION: SCHEMA_VERSION,
    SCHEMA_COMPAT: SCHEMA_COMPAT,
    COLLECTIONS: COLLECTIONS,
    LIMITS: LIMITS,
    FIELDS: FIELDS,
    UPLOAD_KINDS: UPLOAD_KINDS,
    PATTERNS: { asset: ASSET_RE, media: MEDIA_RE, doi: DOI_RE, paperDate: PAPER_DATE_RE, period: PERIOD_RE, yearStart: YEAR_START_RE, yearLabel: YEAR_LABEL_RE,
      url: URL_RE, href: HREF_RE, email: EMAIL_RE, phone: PHONE_RE },
    collection: function (id) { return (typeof id === 'string' && BY_ID[id]) || null; },
    typesOf: typesOf,
    slotBlocks: slotBlocks,
    SECTION_KO: SECTION_KO,
    projectsDoorOk: function (blocks) { return projectsDoorOk(isObj(blocks && blocks[0]) ? blocks[0].groups : []); },
    PROJECTS_DOOR_MSG: PROJECTS_DOOR_MSG,
    canonicalize: canonicalize,
    validateItem: validateItem,
    canonItem: canonItem,
    countsFor: countsFor,
    mediaRefs: mediaRefs,
    itemsOf: itemsOf,
    diffStats: diffStats,
    splitCitation: splitCitation,
    composeCitation: composeCitation,
    groupFor: groupFor,
    placeItem: placeItem,
    insertItem: insertItem,
    sortKey: sortKey,
    compareKeys: compareKeys,
    yearOf: yearOf,
    maxYear: maxYear,
    isYearLabel: isYearLabel,
    isMediaPath: isMediaPath,
    isImagePath: isImagePath,
    josa: josa
  };
}));
