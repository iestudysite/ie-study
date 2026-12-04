// IE Study: read IE course sections from Edugate's public "offered courses" page.
// Loaded by the "Update sections" bookmark while an admin/rep has an Edugate page open. It reads
// the IEDN list (Riyadh, male, bachelor) once, then the details of the sections the site asks
// for, one request at a time with a pause, and hands the result to the IE Study tab that the
// bookmark opened. It sends nothing anywhere else and changes nothing on Edugate.
;(() => {
  const SITE = window.__iesSite
  const win = window.__iesWin
  if (location.hostname !== 'edugate.ksu.edu.sa') {
    alert('افتح موقع Edugate أولاً (edugate.ksu.edu.sa) ثم اضغط الزر.')
    return
  }
  if (!SITE || !win || win.closed) {
    alert('المتصفح منع فتح صفحة IE Study. اسمح بالنوافذ المنبثقة لـ Edugate وجرب مرة ثانية.')
    return
  }
  if (window.__iesRunning) return
  window.__iesRunning = true

  const send = (m) => {
    if (!win.closed) win.postMessage(m, SITE)
  }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const PAGE = location.origin + '/ksu/ui/guest/timetable/index/scheduleTreeCoursesIndex.faces'
  const viewState = (h) => {
    const m = h.match(/javax\.faces\.ViewState[^>]*value="([^"]+)"/)
    if (!m) throw new Error('Edugate page changed (no ViewState)')
    return m[1]
  }
  const post = async (fields) => {
    const r = await fetch(PAGE, { method: 'POST', body: new URLSearchParams(fields), credentials: 'include' })
    if (!r.ok) throw new Error('Edugate answered ' + r.status)
    return r.text()
  }
  const text = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '')

  async function run(want) {
    const codes = new Set(want.codes || [])
    const known = new Set(want.known || [])
    const always = want.always || []
    send({ type: 'ies-progress', stage: 'list' })
    const r0 = await fetch(PAGE, { credentials: 'include' })
    const h0 = await r0.text()
    const h1 = await post({
      myForm: 'myForm',
      'myForm:indexs': '12_5_0', // IEDN الهندسة الصناعية
      'myForm:select2': '1', // الرياض - طلاب
      'myForm:select1': '4', // البكالوريوس
      'javax.faces.ViewState': viewState(h0),
      'myForm:commandLink': 'myForm:commandLink',
    })
    if (!h1.includes('IEDN')) throw new Error('Could not open the IEDN programme on Edugate')
    const h2 = await post({
      myForm: 'myForm',
      'myForm:courseCodeId': '',
      'myForm:courseNameId': '',
      'myForm:tableItem': '0',
      'myForm:sectionTypeItem': '0',
      'myForm:sectionStatusItem': '-1',
      'javax.faces.ViewState': viewState(h1),
      'myForm:searchTimeCmd': 'myForm:searchTimeCmd',
    })
    const doc = new DOMParser().parseFromString(h2, 'text/html')
    const table = doc.getElementById('myForm:timetable')
    if (!table || !table.tBodies[0]) throw new Error('Edugate returned no section table')
    const termMatch = doc.body.textContent.replace(/\s+/g, ' ').match(/الفصل [^ ]+ \d{4}\/\d{4}/)
    const rows = []
    for (const tr of table.tBodies[0].rows) {
      if (tr.cells.length < 8) continue
      const code = text(tr.cells[0])
      if (!codes.has(code)) continue
      const idx = (tr.cells[7].innerHTML.match(/showToolTipDilaog\(event,\s*'(\d+)'/) || [])[1]
      const inp = tr.cells[7].querySelector('input')
      rows.push({
        code,
        name: text(tr.cells[1]),
        section: text(tr.cells[2]),
        act: text(tr.cells[3]),
        hours: text(tr.cells[4]),
        status: text(tr.cells[6]),
        _idx: idx,
        _camp: inp ? inp.value : '1',
      })
    }
    const need = rows.filter((r) => r._idx != null && (want.full || !known.has(r.section) || always.some((a) => r.code.includes(a))))
    const dec = (buf, ct) => new TextDecoder(/1256/.test(ct || '') ? 'windows-1256' : 'utf-8').decode(buf)
    let done = 0
    for (const r of need) {
      if (win.closed) throw new Error('IE Study tab was closed')
      let tries = 0
      for (;;) {
        const res = await fetch('/ksu/ajaxGetSectionAllocationsServlet?courseIndex=' + r._idx + '&campusCode=' + encodeURIComponent(r._camp), {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
          body: '',
          credentials: 'include',
        })
        const t = dec(await res.arrayBuffer(), res.headers.get('content-type'))
        if (res.ok && t.trim() !== 'busy') {
          r.d = t
          break
        }
        // Edugate says it is busy: back off, and give up after a few tries
        if (++tries >= 3) throw new Error('Edugate is busy. Try again later.')
        await sleep(4000 * tries)
      }
      done++
      if (done % 5 === 0 || done === need.length) send({ type: 'ies-progress', stage: 'details', done, total: need.length })
      await sleep(150)
    }
    for (const r of rows) {
      delete r._idx
      delete r._camp
    }
    send({ type: 'ies-data', read: { term: termMatch ? termMatch[0] : '', rows } })
  }

  let started = false
  window.addEventListener('message', (e) => {
    if (e.origin !== SITE || e.source !== win || !e.data || e.data.type !== 'ies-hello' || started) return
    started = true
    run(e.data)
      .catch((err) => send({ type: 'ies-error', message: String((err && err.message) || err) }))
      .finally(() => {
        window.__iesRunning = false
      })
  })
  const ping = setInterval(() => {
    if (started || win.closed) return clearInterval(ping)
    send({ type: 'ies-ready' })
  }, 500)
})()
