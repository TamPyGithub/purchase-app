let inquirySelection = null;
let inquirySubmitted = '';

function inquiryMatches(query) {
  const q = normalizeSearchText(query);
  if (!q) return [];
  const rows = [
    ...state.requests.map(r => ({kind:'request', id:r.id, code:r.code || r.id, date:r.requestDate, detail:r.department || 'Chưa có phòng ban', aliases:[r.code]})),
    ...state.orders.map(o => ({kind:'order', id:o.id, code:o.contractNo || o.code || o.id, date:o.orderDate, detail:findSupplier(o.supplierId)?.name || 'Chưa có nhà cung cấp', aliases:[o.contractNo,o.code]}))
  ];
  return rows.filter(r => r.aliases.some(s => normalizeSearchText(s).includes(q)))
    .sort((a,b) => Number(b.aliases.some(s=>normalizeSearchText(s)===q))-Number(a.aliases.some(s=>normalizeSearchText(s)===q)) || a.code.localeCompare(b.code,'vi'));
}

function inquiryChain(selection) {
  const order = selection.kind === 'order' ? findOrder(selection.id) : null;
  const request = selection.kind === 'request' ? findRequest(selection.id) : findRequest(order?.requestId) || findRequest(findTender(order?.tenderId)?.requestId);
  const orders = selection.kind === 'order' ? (order ? [order] : []) : request ? state.orders.filter(o => o.requestId===request.id || findTender(o.tenderId)?.requestId===request.id) : [];
  const tenders = selection.kind === 'order' ? state.tenders.filter(t => t.id===order?.tenderId) : request ? state.tenders.filter(t => t.requestId===request.id || orders.some(o=>o.tenderId===t.id)) : [];
  return {request,tenders,orders};
}

function renderInquiry() {
  const e = escapeXml, date = value => validPaymentDate(value || '') ? formatDateDisplay(value) : 'Chưa ghi nhận ngày';
  const matches = inquiryMatches(inquirySubmitted);
  const status = document.getElementById('inquiryStatus'), output = document.getElementById('inquiryOutput');
  status.textContent = !inquirySubmitted ? 'Nhập số chứng từ để bắt đầu tra cứu.' : matches.length ? `${matches.length} kết quả. Chọn hồ sơ để xem quá trình.` : 'Không tìm thấy giấy xin mua hoặc hợp đồng phù hợp.';
  document.getElementById('inquiryMatches').innerHTML = matches.length ? `<div class="inquiry-results"><table><thead><tr><th>Loại hồ sơ</th><th>Số chứng từ</th><th>Ngày chứng từ</th><th>Phòng ban / Nhà cung cấp</th><th></th></tr></thead><tbody>${matches.map(r=>`<tr><td>${r.kind==='request'?'Giấy xin mua':'Hợp đồng'}</td><td>${e(r.code)}</td><td>${e(date(r.date))}</td><td>${e(r.detail)}</td><td><button type="button" class="mini-button" data-inquiry-kind="${r.kind}" data-inquiry-id="${e(r.id)}" aria-pressed="${inquirySelection?.kind===r.kind&&inquirySelection?.id===r.id}">Xem quá trình</button></td></tr>`).join('')}</tbody></table></div>` : '';
  if (!inquirySelection || !matches.some(r=>r.kind===inquirySelection.kind&&r.id===inquirySelection.id)) { inquirySelection=null; output.innerHTML=''; return; }
  const {request,tenders,orders} = inquiryChain(inquirySelection);
  const field = (label,value) => `<div><dt>${e(label)}</dt><dd>${e(value == null || value === '' ? '—' : value)}</dd></div>`;
  const open = (kind,id) => `<button type="button" class="mini-button" data-inquiry-open="${kind}" data-inquiry-id="${e(id)}">Mở chứng từ</button>`;
  const card = (title,fields,kind,id) => `<section class="inquiry-card"><div class="inquiry-card-heading"><h4>${e(title)}</h4>${kind?open(kind,id):''}</div><dl>${fields}</dl></section>`;
  const missing = message => `<p class="inquiry-missing">${e(message)}</p>`;
  const items = rows => (rows || []).map(i=>`${i.item || ''}: ${i.quantity ?? ''} ${i.unit || ''}`).join('; ');
  const req = request ? card('1. Giấy xin mua · '+(request.code||request.id),field('Ngày xin mua',date(request.requestDate))+field('Phòng ban',request.department)+field('Tên chung hàng hóa',getRequestGoodsName(request))+field('Trạng thái',request.status)+field('Danh mục đề nghị',items(getRequestItems(request)))+field('Giá trị đề nghị',formatMoney(getRequestTotal(request)))+field('Lý do',request.reason),'request',request.id) : missing('Chưa có giấy xin mua liên kết với hợp đồng này.');
  const tenderCards = tenders.map(t=>card('Kết quả đấu thầu',field('Ngày đấu thầu',date(t.tenderDate))+field('Nhà cung cấp được chọn',findSupplier(t.selectedSupplierId)?.name || 'Chưa chọn')+field('Số báo giá',(t.quotes||[]).length)+field('Lý do lựa chọn',t.selectionReason),'tender',t.id)).join('');
  const branches = orders.map(o=>{
    const receipts=state.receipts.filter(r=>r.orderId===o.id), payments=state.payments.filter(p=>!isOtherPayment(p)&&p.orderId===o.id);
    const contract=card('3. Hợp đồng · '+(o.contractNo||o.code||o.id),field('Ngày hợp đồng',date(o.orderDate))+field('Nhà cung cấp',findSupplier(o.supplierId)?.name)+field('Giá trị hợp đồng',formatMoney(getOrderTotal(o)))+field('Ngày giao dự kiến',date(o.expectedDate))+field('Trạng thái',o.status)+field('Danh mục mua',items(getOrderItems(o))),'order',o.id);
    const received=receipts.map(r=>card('Giao hàng / Nghiệm thu',field('Ngày nhận hàng / nghiệm thu',date(r.receivedDate))+field('Chủ nhiệm nghiệm thu',r.acceptanceChair)+field('Thực nhận',items(r.items))+field('Giá trị nghiệm thu',r.totalAmount == null ? 'Chưa ghi nhận' : formatMoney(r.totalAmount))+field('Kết quả',r.condition)+field('Kết luận',r.conclusion),'receipt',r.id)).join('');
    const paid=payments.map(p=>card('Chứng từ thanh toán · '+(p.invoiceNo||'Chưa có số hóa đơn'),field('Ngày nhận chứng từ',date(p.documentReceivedDate))+field('Ngày lập chứng từ',date(p.documentDate))+field('Ngày hóa đơn',date(p.invoiceDate))+field('Nội dung',p.description)+field('Số tiền',formatMoney(p.amount))+field('Hạn thanh toán',date(p.dueDate))+field('Ngày thanh toán',p.paymentDate?date(p.paymentDate):'Chưa ghi nhận ngày thanh toán')+field('Đã trả hiện tại',formatMoney(paymentPaidAmount(p)))+field('Còn phải trả',formatMoney(reportRemaining(p)))+field('Trạng thái',updatePaymentStatus(p)),'payment',p.id)).join('');
    return `<section class="inquiry-branch"><h3>${e(o.contractNo||o.code||o.id)}</h3>${contract}${!findTender(o.tenderId)?missing('Hợp đồng chưa liên kết trực tiếp với kết quả đấu thầu.'):''}<h4>4. Giao hàng và nghiệm thu</h4>${received||missing('Chưa ghi nhận biên bản nghiệm thu.')}<h4>5. Thanh toán</h4>${paid||missing('Chưa lập chứng từ thanh toán cho hợp đồng này.')}</section>`;
  }).join('');
  output.innerHTML=`<header><h3>Quá trình mua hàng · ${e(matches.find(r=>r.kind===inquirySelection.kind&&r.id===inquirySelection.id).code)}</h3><p>Ngày tháng lấy từ chứng từ đã lưu; ngày giao dự kiến không phải ngày giao thực tế. App hiện chưa lưu giờ thực hiện và ngày giao riêng ngoài ngày nhận/nghiệm thu.</p>${inquirySelection.kind==='order'?'<p>Đang xem riêng hợp đồng đã chọn và các chứng từ liên kết.</p>':'<p>Hiển thị tất cả hợp đồng liên kết với giấy xin mua này.</p>'}</header><div class="inquiry-timeline">${req}<h4>2. Đấu thầu</h4>${tenderCards||missing('Chưa có kết quả đấu thầu liên kết.')} ${branches||missing('Chưa lập hợp đồng; chưa có nghiệm thu và thanh toán theo hợp đồng.')}</div>`;
  const printButton=document.createElement('button');
  printButton.type='button';printButton.id='printInquiry';printButton.className='primary-button';printButton.textContent='In kết quả truy vấn';
  printButton.addEventListener('click',printInquiryResult);
  output.querySelector('header').prepend(printButton);
}

function printInquiryResult() {
  if(!inquirySelection)return;
  const output=document.getElementById('inquiryOutput');
  if(!output.querySelector('.inquiry-timeline'))return;
  // Snapshot exactly the selected, displayed result, including all contract branches.
  const copy=output.cloneNode(true);
  copy.querySelectorAll('button').forEach(button=>button.remove());
  const title=copy.querySelector('header h3').textContent;
  const html=`<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>${escapeXml(title)}</title><style>
  @page{size:A4 portrait;margin:14mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;font-size:10pt;line-height:1.4;color:#111;margin:0;padding:18px}h1{font-size:17pt;text-align:center;margin:10px 0 18px}.brand{text-align:center;font-size:10pt}h3{font-size:12pt}h4{font-size:10.5pt}h3,h4{break-after:avoid}p{margin:8px 0}header{border-bottom:1px solid #555;padding-bottom:10px;margin-bottom:14px}header p,.stamp{font-size:9pt;color:#444}.inquiry-card{border:1px solid #aaa;padding:10px;margin:10px 0;break-inside:auto}.inquiry-card-heading h4{margin:0 0 8px}.inquiry-card dl{margin:0;display:block}.inquiry-card dl>div{display:block;margin:5px 0;break-inside:avoid}dt{display:inline;font-weight:bold}dt:after{content:': '}dd{display:inline;margin:0;white-space:pre-wrap;overflow-wrap:anywhere}.inquiry-branch{margin-top:16px;border-top:2px solid #555;padding-top:8px}.inquiry-missing{border-left:3px solid #777;padding:8px;background:#f5f5f5;break-inside:avoid}footer{display:flex;gap:20px;justify-content:space-around;text-align:center;margin-top:24px;padding-bottom:65px;break-inside:avoid}footer>div{flex:1}small{font-size:9pt}@media print{body{padding:0}}
  </style></head><body><div class="brand">TAMKTVD · QUẢN LÝ MUA HÀNG</div><h1>KẾT QUẢ TRUY VẤN QUÁ TRÌNH MUA HÀNG</h1><p class="stamp">Ngày in: ${escapeXml(formatDateDisplay(currentDateValue()))} · Đơn vị tiền: VND</p>${copy.innerHTML}<footer><div><b>Người lập</b><br><small>(Ký, ghi rõ họ tên)</small></div><div><b>Người kiểm tra</b><br><small>(Ký, ghi rõ họ tên)</small></div></footer></body></html>`;
  showDocumentPrint(html,'Bản in gồm toàn bộ quá trình của hồ sơ đang xem, kể cả nội dung bên dưới màn hình. Ngày tháng và số tiền theo kết quả truy vấn tại lúc mở bản in.');
}

document.getElementById('inquirySearchForm').addEventListener('submit',event=>{
  event.preventDefault(); inquirySubmitted=document.getElementById('inquiryQuery').value.trim();
  const matches=inquiryMatches(inquirySubmitted); inquirySelection=matches.length===1?{kind:matches[0].kind,id:matches[0].id}:null; renderInquiry();
});
document.getElementById('inquiryClear').addEventListener('click',()=>{inquirySubmitted='';inquirySelection=null;document.getElementById('inquiryQuery').value='';renderInquiry();});
document.getElementById('inquiryMatches').addEventListener('click',event=>{const b=event.target.closest('[data-inquiry-kind]');if(b){inquirySelection={kind:b.dataset.inquiryKind,id:b.dataset.inquiryId};renderInquiry();}});
document.getElementById('inquiryOutput').addEventListener('click',event=>{const b=event.target.closest('[data-inquiry-open]');if(b){const actions={request:openEditRequest,tender:openEditTender,order:openEditOrder,receipt:openEditReceipt,payment:openEditPayment};actions[b.dataset.inquiryOpen]?.(b.dataset.inquiryId);}});

let reportPeriod = {from:'',to:'',missing:false,paymentDate:'documentReceivedDate'};
let currentReport = null;
function periodActive() { return !!(reportPeriod.from || reportPeriod.to || reportPeriod.missing); }
function dateInPeriod(value) {
  const date = toStorageDate(value || '');
  const valid = validPaymentDate(date);
  if (reportPeriod.missing) return !valid;
  if (!periodActive()) return true;
  return valid && (!reportPeriod.from || date >= reportPeriod.from) && (!reportPeriod.to || date <= reportPeriod.to);
}
function recordInPeriod(record, kind) {
  if (!record || kind === 'suppliers') return true;
  const fields = {requests:'requestDate',tenders:'tenderDate',orders:'orderDate',receipts:'receivedDate',payments:reportPeriod.paymentDate};
  return !fields[kind] || dateInPeriod(record[fields[kind]]);
}
function periodLabel() {
  return reportPeriod.missing ? 'Chứng từ chưa có ngày hợp lệ' : !periodActive() ? 'Toàn bộ thời gian' : `${reportPeriod.from ? formatDateDisplay(reportPeriod.from) : 'Từ đầu'} – ${reportPeriod.to ? formatDateDisplay(reportPeriod.to) : 'đến nay'}`;
}
function paymentDateLabel() { return {documentReceivedDate:'Ngày nhận chứng từ',documentDate:'Ngày lập chứng từ',invoiceDate:'Ngày hóa đơn',dueDate:'Hạn thanh toán',paymentDate:'Ngày thanh toán'}[reportPeriod.paymentDate]; }
function applyPeriod() {
  const from=document.getElementById('periodFrom').value,to=document.getElementById('periodTo').value;
  if(from && to && from>to) { document.getElementById('periodStatus').textContent='Từ ngày phải trước hoặc bằng Đến ngày.'; return false; }
  reportPeriod={from,to,missing:document.getElementById('periodMissing').value==='missing',paymentDate:document.getElementById('periodPaymentDate').value};
  document.getElementById('periodStatus').textContent=periodLabel()+' · Giấy xin mua: ngày giấy; đấu thầu: ngày đấu thầu; hợp đồng: ngày đặt; nghiệm thu: ngày nhận; thanh toán: '+paymentDateLabel()+'. Tổng quan: hợp đồng theo ngày đặt, thanh toán khác theo ngày lập. Danh mục nhà cung cấp giữ toàn bộ.';
  renderDashboard();applyMainSearches();renderReport();return true;
}
function refreshReportOptions() {
  const department=document.getElementById('reportDepartment'),supplier=document.getElementById('reportSupplier');
  const d=department.value,s=supplier.value;
  const names=[...new Set([...state.requests.map(r=>r.department),...state.payments.map(p=>p.department)].filter(Boolean))].sort((a,b)=>a.localeCompare(b,'vi'));
  department.innerHTML='<option value="">Tất cả</option>'+names.map(n=>`<option value="${escapeXml(n)}">${escapeXml(n)}</option>`).join('');
  supplier.innerHTML='<option value="">Tất cả</option>'+state.suppliers.map(p=>`<option value="${escapeXml(p.id)}">${escapeXml(p.name)}</option>`).join('');
  department.value=names.includes(d)?d:'';supplier.value=state.suppliers.some(p=>p.id===s)?s:'';
}
function reportSummary(title,basis,headers,money,rows) {
  const total=headers.map((_,i)=>money.includes(i)?rows.reduce((s,r)=>s+Number(r[i]||0),0):i===1?'Tổng cộng':'');
  return {title,basis,headers,money,rows,total};
}
function reportOrderDepartment(order) {
  return (findRequest(order.requestId)||findRequest(findTender(order.tenderId)?.requestId))?.department||'';
}
function reportPaymentReferences(payment) {
  if (isOtherPayment(payment)) return ['—', '—'];
  const order = findOrder(payment.orderId);
  if (!order) return ['—', '—'];
  const request = findRequest(order.requestId) || findRequest(findTender(order.tenderId)?.requestId);
  return [request?.code || '—', order.contractNo || order.code || '—'];
}
function reportRemaining(p) { return Math.max(0,Number(p.amount||0)-paymentPaidAmount(p)); }
function reportDue(p) {
  const due=toStorageDate(p.dueDate||''),today=currentDateValue();
  if(!validPaymentDate(due))return {label:'Chưa có hạn',days:''};
  const days=Math.max(0,Math.round((Date.parse(today+'T00:00:00Z')-Date.parse(due+'T00:00:00Z'))/86400000));
  return {label:days?'Quá hạn':due===today?'Đến hạn hôm nay':'Chưa đến hạn',days};
}
function buildAdditionalReport(kind,selected) {
  if(kind==='suppliers') {
    const groups=new Map();
    const group=(id,name)=>{const key=id||'name:'+name; if(!groups.has(key))groups.set(key,{name:name||'Chưa xác định',contract:0,other:0,paid:0,left:0});return groups.get(key)};
    for(const o of state.orders)if(dateInPeriod(o.orderDate)&&selected(reportOrderDepartment(o),o.supplierId))group(o.supplierId,findSupplier(o.supplierId)?.name).contract+=Number(getOrderTotal(o));
    for(const p of state.payments) {
      const supplier=paymentSupplier(p),id=supplier?.id||p.supplierId,name=supplier?.name||p.payeeName;
      if(!selected(paymentDepartment(p),id))continue;
      if(isOtherPayment(p)&&dateInPeriod(p.documentDate))group(id,name).other+=Number(p.amount||0);
      if(recordInPeriod(p,'payments')) {const r=group(id,name);r.paid+=paymentPaidAmount(p);r.left+=reportRemaining(p)}
    }
    const rows=[...groups.values()].sort((a,b)=>b.contract+b.other-a.contract-a.other).map((r,i)=>[i+1,r.name,r.contract,r.other,r.paid,r.left]);
    return reportSummary('Tổng hợp theo nhà cung cấp/người nhận tiền','Giá trị hợp đồng theo ngày hợp đồng; thanh toán khác theo ngày lập. Đã trả/còn phải trả theo chứng từ lọc bằng '+paymentDateLabel()+', tính tại hiện tại. Các cột dùng căn cứ ngày khác nhau; không lấy giá trị hợp đồng trừ đã trả để tính công nợ.', ['STT','Nhà cung cấp/người nhận','Giá trị hợp đồng','Thanh toán khác','Đã trả hiện tại','Còn phải trả hiện tại'],[2,3,4,5],rows);
  }
  if(kind==='progress') {
    const rows=[];
    for(const request of state.requests) {
      if(!dateInPeriod(request.requestDate))continue;
      const tenders=state.tenders.filter(t=>t.requestId===request.id);
      const orders=state.orders.filter(o=>o.requestId===request.id||tenders.some(t=>t.id===o.tenderId));
      if(!selected(request.department,supplierIdForRequest()))continue;
      function supplierIdForRequest(){return orders.find(o=>selected(request.department,o.supplierId))?.supplierId||tenders.find(t=>selected(request.department,t.selectedSupplierId))?.selectedSupplierId||''}
      const scopedOrders=orders.filter(o=>selected(request.department,o.supplierId));
      const scopedTenders=tenders.filter(t=>selected(request.department,t.selectedSupplierId));
      const receipts=state.receipts.filter(r=>scopedOrders.some(o=>o.id===r.orderId));
      const payments=state.payments.filter(p=>!isOtherPayment(p)&&scopedOrders.some(o=>o.id===p.orderId));
      const missing=[];
      if(!scopedTenders.length)missing.push('Chưa có kết quả đấu thầu');
      else if(scopedTenders.some(t=>!t.selectedSupplierId))missing.push('Chưa chọn nhà cung cấp');
      if(!scopedOrders.length)missing.push('Chưa có hợp đồng');
      for(const o of scopedOrders) {
        const code=o.contractNo||o.code||o.id;
        if(!receipts.some(r=>r.orderId===o.id))missing.push(code+': chưa nghiệm thu');
        else if(receipts.some(r=>r.orderId===o.id&&r.condition!=='Đạt'))missing.push(code+': cần xử lý kết quả nghiệm thu');
        if(!payments.some(p=>p.orderId===o.id))missing.push(code+': chưa lập chứng từ thanh toán');
      }
      if(payments.some(p=>reportRemaining(p)>0))missing.push('Còn tiền chưa thanh toán');
      rows.push([rows.length+1,request.code||request.id,formatDateDisplay(request.requestDate),request.department||'—',scopedTenders.map(t=>formatDateDisplay(t.tenderDate)||'Chưa có ngày').join('\n')||'Chưa có',scopedOrders.map(o=>o.contractNo||o.code||o.id).join('\n')||'Chưa có',receipts.map(r=>formatDateDisplay(r.receivedDate)+' · '+(r.condition||'Đã ghi nhận')).join('\n')||'Chưa có',payments.length+' chứng từ',missing.join('\n')||'Đã đủ hồ sơ và thanh toán']);
    }
    return reportSummary('Theo dõi tiến độ mua hàng','Lọc theo ngày giấy xin mua; hiển thị các bước liên kết đến hiện tại, kể cả phát sinh ngoài kỳ. Khi chọn nhà cung cấp chỉ xét hợp đồng/đấu thầu của nhà cung cấp đó. Kết quả nghiệm thu được hiển thị để đối chiếu.', ['STT','Giấy xin mua','Ngày giấy','Phòng ban','Ngày đấu thầu','Hợp đồng','Nghiệm thu / Kết quả','Thanh toán','Bước chưa hoàn thành'],[],rows);
  }
  if(kind==='paid') {
    const payments=state.payments.filter(p=>validPaymentDate(p.paymentDate)&&dateInPeriod(p.paymentDate)&&paymentPaidAmount(p)>0&&selected(paymentDepartment(p),paymentSupplier(p)?.id||p.supplierId)).sort((a,b)=>toStorageDate(a.paymentDate).localeCompare(toStorageDate(b.paymentDate)));
    const rows=payments.map((p,i)=>[i+1,formatDateDisplay(p.paymentDate),paymentSupplier(p)?.name||p.payeeName||'Chưa xác định',paymentDepartment(p)||'—',...reportPaymentReferences(p),p.invoiceNo||'—',p.description||'',paymentPaidAmount(p)]);
    return reportSummary('Các khoản đã thanh toán trong kỳ','Luôn lọc theo Ngày thanh toán, không theo ô Ngày lọc thanh toán. Chứng từ đã trả nhưng chưa có ngày được loại khỏi báo cáo. App hiện lưu một ngày thanh toán cho mỗi chứng từ, chưa theo dõi riêng từng lần trả.', ['STT','Ngày thanh toán','Người nhận','Phòng ban','Số giấy xin mua','Số hợp đồng','Số hóa đơn','Nội dung','Số tiền đã trả'],[8],rows);
  }
  if(kind==='unpaid') {
    const mode=document.getElementById('reportDueFilter').value;
    const payments=state.payments.filter(p=>recordInPeriod(p,'payments')&&reportRemaining(p)>0&&selected(paymentDepartment(p),paymentSupplier(p)?.id||p.supplierId)).filter(p=>mode==='all'||(mode==='overdue'?reportDue(p).label==='Quá hạn':mode==='today'?reportDue(p).label==='Đến hạn hôm nay':reportDue(p).label==='Chưa đến hạn')).sort((a,b)=>(toStorageDate(a.dueDate)||'9999').localeCompare(toStorageDate(b.dueDate)||'9999'));
    const rows=payments.map((p,i)=>[i+1,paymentSupplier(p)?.name||p.payeeName||'Chưa xác định',paymentDepartment(p)||'—',...reportPaymentReferences(p),p.invoiceNo||'—',p.description||'',reportRemaining(p),formatDateDisplay(p.dueDate)||'—',reportDue(p).days,reportDue(p).label]);
    return reportSummary('Các khoản chưa thanh toán/đến hạn/quá hạn','Lọc theo '+paymentDateLabel()+'. Còn phải trả và số ngày quá hạn tính tại '+formatDateDisplay(currentDateValue())+', không phải số dư cuối kỳ. Nhóm: '+document.getElementById('reportDueFilter').selectedOptions[0].text+'.', ['STT','Người nhận','Phòng ban','Số giấy xin mua','Số hợp đồng','Số hóa đơn','Nội dung','Còn phải trả','Hạn thanh toán','Số ngày quá hạn','Tình trạng hạn'],[7],rows);
  }
  return null;
}
function buildReport(kind, department='', supplierId='') {
  const selected=(dept,sup)=> (!department || dept===department) && (!supplierId || sup===supplierId);
  const additional=buildAdditionalReport(kind,selected);
  if(additional)return additional;
  if(kind==='departments') {
    const groups=new Map();
    const add=(dept,amount,other)=>{dept=dept||'Chưa xác định phòng ban';const r=groups.get(dept)||{name:dept,count:0,contracts:0,other:0};if(other)r.other+=amount;else{r.count++;r.contracts+=amount}groups.set(dept,r)};
    for(const order of state.orders) {
      const dept=(findRequest(order.requestId)||findRequest(findTender(order.tenderId)?.requestId))?.department||'';
      if(dateInPeriod(order.orderDate)&&selected(dept,order.supplierId))add(dept,Number(getOrderTotal(order)),false);
    }
    for(const p of state.payments)if(isOtherPayment(p)&&dateInPeriod(p.documentDate)&&selected(p.department||'',p.supplierId))add(p.department,Number(p.amount||0),true);
    const rows=[...groups.values()].sort((a,b)=>(b.contracts+b.other)-(a.contracts+a.other)).map((r,i)=>[i+1,r.name,r.count,r.contracts,r.other,r.contracts+r.other]);
    return {title:'Tổng hợp mua hàng theo phòng ban',basis:'Hợp đồng theo ngày đặt; thanh toán khác theo ngày lập chứng từ. Giá trị đã gồm chiết khấu và VAT; không cộng lại chứng từ thanh toán theo hợp đồng.',headers:['STT','Phòng ban','Số hợp đồng','Giá trị hợp đồng','Thanh toán khác','Tổng chi phí'],money:[3,4,5],rows,total:['','Tổng cộng',rows.reduce((s,r)=>s+r[2],0),... [3,4,5].map(c=>rows.reduce((s,r)=>s+r[c],0))]};
  }
  const unpaid=kind==='unpaid';
  const payments=state.payments.filter(p=>recordInPeriod(p,'payments')&&selected(paymentDepartment(p),paymentSupplier(p)?.id||p.supplierId)&&(!unpaid||Number(p.amount)-paymentPaidAmount(p)>0));
  payments.sort((a,b)=>(toStorageDate(a[reportPeriod.paymentDate]||'')).localeCompare(toStorageDate(b[reportPeriod.paymentDate]||''))||a.id.localeCompare(b.id));
  const rows=payments.map((p,i)=>[i+1,(paymentSupplier(p)?.name||p.payeeName||'Chưa xác định')+'\n'+(isOtherPayment(p)?'Thanh toán khác':'Theo hợp đồng'),paymentDepartment(p)||'—',...reportPaymentReferences(p),(p.invoiceNo||'—')+'\n'+(formatDateDisplay(p.invoiceDate)||''),p.description||'','Nhận: '+formatDateDisplay(p.documentReceivedDate)+'\nLập: '+formatDateDisplay(p.documentDate),'Hạn: '+formatDateDisplay(p.dueDate)+'\nTrả: '+(formatDateDisplay(p.paymentDate)||'—'),Number(p.amount||0),paymentPaidAmount(p),Math.max(0,Number(p.amount)-paymentPaidAmount(p)),updatePaymentStatus(p)]);
  return {title:unpaid?'Các khoản chưa thanh toán':'Chi tiết chứng từ thanh toán',basis:'Lọc theo '+paymentDateLabel()+'. Số đã trả và còn lại là số hiện tại của các chứng từ được chọn, không phải số dư tại cuối kỳ. Khoản trả từng phần chỉ ghi trong nội dung chưa được tự tính.',headers:['STT','Người nhận / Loại','Phòng ban','Số giấy xin mua','Số hợp đồng','Hóa đơn / Ngày','Nội dung','Ngày nhận / Lập CT','Hạn / Ngày trả','Số tiền','Đã trả hiện tại','Còn lại hiện tại','Trạng thái'],money:[9,10,11],rows,total:['','Tổng cộng','','','','','','','',...[9,10,11].map(c=>rows.reduce((s,r)=>s+r[c],0)),'']};
}
function renderReport() {
  const kind=document.getElementById('reportKind').value,department=document.getElementById('reportDepartment').value,supplierId=document.getElementById('reportSupplier').value;
  currentReport=buildReport(kind,department,supplierId);
  document.getElementById('reportDueControl').hidden=kind!=='unpaid';
  const widths={departments:[4,27,12,19,19,19],suppliers:[4,28,17,17,17,17],progress:[4,10,9,9,10,12,13,7,26],paid:[3,9,17,9,8,13,10,20,11],unpaid:[3,16,8,8,12,9,15,10,8,5,6]};
  const columnWidths=widths[kind];
  const r=currentReport,cell=(v,i)=>escapeXml(r.money.includes(i)?(Number(v)===0?'0':formatNumber(v)):v).replace(/\b\d{2}\/\d{2}\/\d{4}\b/g,date=>`<span class="report-date">${date}</span>`);
  document.getElementById('reportOutput').innerHTML=`<header><p>TAMKTVD · QUẢN LÝ MUA HÀNG</p><h2>${escapeXml(r.title)}</h2><p>${escapeXml(periodLabel())}</p><p>Phòng ban: ${escapeXml(department||'Tất cả')} · Người nhận: ${escapeXml(findSupplier(supplierId)?.name||'Tất cả')}</p><p class="report-basis">${escapeXml(r.basis)}</p><p>Đơn vị: VND · ${r.rows.length} dòng · Ngày lập báo cáo: ${escapeXml(formatDateDisplay(currentDateValue()))}</p></header><div class="report-table-wrap"><table class="${kind==='payments'?'payment-report':'summary-report'}">${columnWidths?`<colgroup>${columnWidths.map(w=>`<col style="width:${w}%">`).join('')}</colgroup>`:''}<thead><tr>${r.headers.map(h=>`<th>${escapeXml(h)}</th>`).join('')}</tr></thead><tbody>${r.rows.map(row=>`<tr>${row.map((v,i)=>`<td class="${r.money.includes(i)?'report-money':''}">${cell(v,i)}</td>`).join('')}</tr>`).join('')||`<tr><td colspan="${r.headers.length}">Không có dữ liệu phù hợp.</td></tr>`}<tr class="report-total">${r.total.map((v,i)=>`<td class="${r.money.includes(i)?'report-money':''}">${cell(v,i)}</td>`).join('')}</tr></tbody></table></div><footer class="report-signatures"><div>Người lập<br><small>(Ký, ghi rõ họ tên)</small></div><div>Người kiểm tra<br><small>(Ký, ghi rõ họ tên)</small></div><div>Người phê duyệt<br><small>(Ký, ghi rõ họ tên)</small></div></footer>`;
}
document.getElementById('periodFilter').addEventListener('submit',e=>{e.preventDefault();applyPeriod()});
document.getElementById('clearPeriod').addEventListener('click',()=>{document.getElementById('periodFilter').reset();applyPeriod()});
for(const id of ['periodFrom','periodTo'])document.getElementById(id).addEventListener('input',()=>document.getElementById('periodPreset').value='custom');
document.getElementById('periodPreset').addEventListener('change',e=>{
 const now=new Date(),y=now.getFullYear(),m=now.getMonth();let from='',to='';
 const iso=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
 if(e.target.value==='custom')return;
 if(e.target.value==='month'){from=iso(new Date(y,m,1));to=iso(new Date(y,m+1,0))}
 if(e.target.value==='previous'){from=iso(new Date(y,m-1,1));to=iso(new Date(y,m,0))}
 if(e.target.value==='quarter'){const q=Math.floor(m/3)*3;from=iso(new Date(y,q,1));to=iso(new Date(y,q+3,0))}
 if(e.target.value==='year'){from=iso(new Date(y,0,1));to=iso(new Date(y,11,31))}
 document.getElementById('periodFrom').value=from;document.getElementById('periodTo').value=to;
});
document.getElementById('viewReport').addEventListener('click',applyPeriod);
for(const id of ['reportKind','reportDepartment','reportSupplier','reportDueFilter'])document.getElementById(id).addEventListener('change',renderReport);
document.getElementById('printReport').addEventListener('click',()=>{if(applyPeriod())window.print()});
document.getElementById('exportReport').addEventListener('click',()=>{if(applyPeriod()){const r=currentReport;downloadExcelFile('bao-cao-'+document.getElementById('reportKind').value+'.xls',r.title+' · '+periodLabel(),r.headers,[...r.rows,r.total])}});


const STORAGE_KEY = "purchase-tracking-data-v1";
const CLOUD_CONFIG_KEY = "purchase-cloud-config-v1";
const CLOUD_TABLE = "purchase_app_data";
const CLOUD_ROW_ID = "company-main";
const DEFAULT_SUPABASE_URL = "";
const DEFAULT_SUPABASE_ANON_KEY = "";

const today = new Date();
const addDays = (days) => {
  const next = new Date(today);
  next.setDate(today.getDate() + days);
  return next.toISOString().slice(0, 10);
};

const initialData = {
  units: ["cái", "cuộn", "thùng", "cây", "hộp", "kg", "mét", "bộ"],
  suppliers: [
    { id: "sup-1", name: "Công ty An Phát", category: "Vật tư sản xuất", contact: "Nguyễn Minh", phone: "0901 222 333", email: "minh@anphat.vn" },
    { id: "sup-2", name: "Tin học Sao Bắc", category: "Thiết bị IT", contact: "Trần Linh", phone: "0914 555 888", email: "sales@saobac.vn" },
    { id: "sup-3", name: "Văn phòng Xanh", category: "Văn phòng phẩm", contact: "Lê Hà", phone: "0988 120 120", email: "contact@vpxanh.vn" }
  ],
  requests: [
    {
      id: "req-1",
      code: "YC-2606-001",
      requestDate: addDays(-8),
      department: "Sản xuất",
      items: [
        { item: "Giắc cắm công nghiệp", specification: "Loại 3 pha, 32A", quantity: 120, unit: "cái", unitPrice: 150000, estimatedPrice: 18000000 },
        { item: "Dây điện chịu nhiệt", specification: "2.5mm, lõi đồng", quantity: 40, unit: "cuộn", unitPrice: 300000, estimatedPrice: 12000000 }
      ],
      reason: "Bổ sung cho dây chuyền mới",
      status: "Chờ duyệt"
    },
    {
      id: "req-2",
      code: "YC-2606-002",
      requestDate: addDays(-7),
      department: "IT",
      items: [
        { item: "Laptop kế toán", specification: "Core i5, RAM 16GB, SSD 512GB", quantity: 3, unit: "cái", unitPrice: 24000000, estimatedPrice: 72000000 }
      ],
      reason: "Thay máy cũ chậm",
      status: "Đã duyệt"
    },
    {
      id: "req-3",
      code: "YC-2606-003",
      requestDate: addDays(-6),
      department: "Hành chính",
      items: [
        { item: "Giấy A4", specification: "Định lượng 70gsm", quantity: 80, unit: "thùng", unitPrice: 300000, estimatedPrice: 24000000 },
        { item: "Bút bi", specification: "Mực xanh, đầu 0.5mm", quantity: 200, unit: "cây", unitPrice: 15000, estimatedPrice: 3000000 }
      ],
      reason: "Dự trù quý 3",
      status: "Đã duyệt"
    }
  ],
  orders: [
    { id: "po-1", code: "PO-2606-001", requestId: "req-2", supplierId: "sup-2", orderDate: addDays(-6), expectedDate: addDays(3), totalAmount: 70500000, status: "Đang giao" },
    { id: "po-2", code: "PO-2606-002", requestId: "req-3", supplierId: "sup-3", orderDate: addDays(-10), expectedDate: addDays(-2), totalAmount: 23200000, status: "Đã nhận" }
  ],
  tenders: [
    {
      id: "td-1",
      requestId: "req-2",
      selectedSupplierId: "sup-2",
      selectionReason: "Giá phù hợp, có sẵn hàng và hỗ trợ bảo hành nhanh.",
      status: "Đã chọn",
      quotes: [
        { supplierId: "sup-2", price: 70500000, deliveryDays: 5, paymentTerm: "Thanh toán sau 30 ngày", note: "Bảo hành 12 tháng" },
        { supplierId: "sup-1", price: 74200000, deliveryDays: 8, paymentTerm: "Đặt cọc 30%", note: "Cần đặt cọc 30%" }
      ]
    }
  ],
  receipts: [
    { id: "gr-1", orderId: "po-2", receivedDate: addDays(-2), receivedQty: 80, condition: "Đạt", note: "Nhận đủ hàng, chứng từ hợp lệ." }
  ],
  payments: [
    { id: "pay-1", orderId: "po-2", invoiceNo: "HD-000918", dueDate: addDays(12), amount: 23200000, paidAmount: 0, status: "Chưa thanh toán" }
  ]
};

const viewTitles = {
  reports: "Báo cáo",
  inquiry: "Truy vấn dữ liệu",
  dashboard: "Tổng quan",
  requests: "Giấy xin mua hàng",
  tenders: "Kết quả đấu thầu",
  orders: "Hợp đồng mua hàng",
  suppliers: "Nhà cung cấp",
  receipts: "Nghiệm thu hàng",
  payments: "Chứng từ thanh toán"
};

const statusAliases = {
  "Cho duyet": "Chờ duyệt",
  "Da duyet": "Đã duyệt",
  "Tu choi": "Từ chối",
  "Dang giao": "Đang giao",
  "Da nhan": "Đã nhận",
  "Da gui NCC": "Đã gửi NCC",
  "Chua thanh toan": "Chưa thanh toán",
  "Thanh toan mot phan": "Thanh toán một phần",
  "Da thanh toan": "Đã thanh toán",
  "Qua han": "Quá hạn",
  "Dat": "Đạt",
  "Thieu hang": "Thiếu hàng",
  "Hu hong": "Hư hỏng",
  "Can kiem tra": "Cần kiểm tra"
};

const statusClass = {
  "Chờ duyệt": "pending",
  "Đã duyệt": "approved",
  "Từ chối": "rejected",
  "Đang giao": "progress",
  "Đã nhận": "done",
  "Đã gửi NCC": "progress",
  "Chưa thanh toán": "pending",
  "Thanh toán một phần": "partial",
  "Đã thanh toán": "paid",
  "Quá hạn": "late",
  "Đạt": "done",
  "Thiếu hàng": "pending",
  "Hư hỏng": "rejected",
  "Cần kiểm tra": "progress",
  "Đã chọn": "approved",
  "Đang đánh giá": "pending"
};

let state = loadData();
let editingRequestId = null;
let editingOrderId = null;
let editingReceiptId = null;
let editingSupplierId = null;
let editingPaymentId = null;
let supplierModalContext = null;
let cloudConfig = loadCloudConfig();
let cloudSaveTimer = null;
let cloudStatusText = "";

function loadData() {
  return onlineEmpty();

  const stored = localStorage.getItem(STORAGE_KEY);
  const data = stored ? JSON.parse(stored) : structuredClone(initialData);
  const units = [...new Set([...(data.units || initialData.units), ...collectUnitsFromData(data)])];
  return normalizeLoadedData({
    ...structuredClone(initialData),
    ...data,
    suppliers: data.suppliers || [],
    requests: data.requests || [],
    orders: data.orders || [],
    tenders: data.tenders || [],
    receipts: data.receipts || [],
    payments: data.payments || [],
    units
  });
}

function saveData(options = {}) {
  return onlineSave();

  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  if (!options.localOnly) queueCloudSave();
}

function loadCloudConfig() {
  return {};

  const stored = localStorage.getItem(CLOUD_CONFIG_KEY);
  const data = stored ? JSON.parse(stored) : {};
  return {
    supabaseUrl: data.supabaseUrl || DEFAULT_SUPABASE_URL,
    supabaseAnonKey: data.supabaseAnonKey || DEFAULT_SUPABASE_ANON_KEY
  };
}

function saveCloudConfig(config) {
  cloudConfig = {
    supabaseUrl: String(config.supabaseUrl || "").trim().replace(/\/$/, ""),
    supabaseAnonKey: String(config.supabaseAnonKey || "").trim()
  };
  localStorage.setItem(CLOUD_CONFIG_KEY, JSON.stringify(cloudConfig));
}

function isCloudConfigured() {
  return Boolean(cloudConfig.supabaseUrl && cloudConfig.supabaseAnonKey);
}

function setCloudStatus(text) {
  cloudStatusText = text;
  const status = document.getElementById("cloudStatus");
  if (status) status.textContent = text;
}

function renderCloudStatus() {
  setCloudStatus(cloudStatusText || (isCloudConfigured() ? "Đã bật đồng bộ" : "Dữ liệu máy này"));
}

function getSupabaseHeaders(extra = {}) {
  return {
    apikey: cloudConfig.supabaseAnonKey,
    Authorization: `Bearer ${cloudConfig.supabaseAnonKey}`,
    "Content-Type": "application/json",
    ...extra
  };
}

async function requestSupabase(path, options = {}) {
  if (!isCloudConfigured()) throw new Error("Chưa cấu hình đồng bộ online");
  const response = await fetch(`${cloudConfig.supabaseUrl}${path}`, {
    ...options,
    headers: getSupabaseHeaders(options.headers || {})
  });
  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || `Supabase lỗi ${response.status}`);
  }
  if (response.status === 204) return null;
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

async function loadDataFromCloud() {
  const rows = await requestSupabase(`/rest/v1/${CLOUD_TABLE}?id=eq.${encodeURIComponent(CLOUD_ROW_ID)}&select=data,updated_at&limit=1`);
  const remoteData = rows?.[0]?.data;
  if (!remoteData) return false;
  state = normalizeLoadedData({
    ...structuredClone(initialData),
    ...remoteData,
    suppliers: remoteData.suppliers || [],
    requests: remoteData.requests || [],
    orders: remoteData.orders || [],
    tenders: remoteData.tenders || [],
    receipts: remoteData.receipts || [],
    payments: remoteData.payments || [],
    units: remoteData.units || initialData.units
  });
  saveData({ localOnly: true });
  return true;
}

async function saveDataToCloudNow() {
  if (!isCloudConfigured()) {
    renderCloudStatus();
    return;
  }
  try {
    setCloudStatus("Đang lưu online...");
    await requestSupabase(`/rest/v1/${CLOUD_TABLE}?on_conflict=id`, {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({
        id: CLOUD_ROW_ID,
        data: state,
        updated_at: new Date().toISOString()
      })
    });
    setCloudStatus("Đã đồng bộ online");
  } catch (error) {
    console.error(error);
    setCloudStatus("Lỗi đồng bộ");
  }
}

function queueCloudSave() {
  if (!isCloudConfigured()) {
    renderCloudStatus();
    return;
  }
  window.clearTimeout(cloudSaveTimer);
  cloudSaveTimer = window.setTimeout(saveDataToCloudNow, 700);
}

async function syncFromCloud() {
  return onlineRefresh(true);

  if (!isCloudConfigured()) {
    setCloudStatus("Chưa cấu hình online");
    return;
  }
  try {
    setCloudStatus("Đang tải dữ liệu...");
    const hasRemoteData = await loadDataFromCloud();
    if (!hasRemoteData) {
      await saveDataToCloudNow();
      setCloudStatus("Đã tạo dữ liệu online");
    } else {
      setCloudStatus("Đã tải dữ liệu online");
    }
    render();
  } catch (error) {
    console.error(error);
    setCloudStatus("Lỗi đồng bộ");
  }
}

function formatMoney(value) {
  return Number(value || 0).toLocaleString("vi-VN") + " VND";
}

function parseNumber(value) {
  return Number(String(value || "").replace(/[^\d]/g, "")) || 0;
}

function formatNumber(value) {
  const number = parseNumber(value);
  return number ? number.toLocaleString("vi-VN") : "";
}

function formatNumberInput(input) {
  input.value = /^0+$/.test(input.value) ? '0' : formatNumber(input.value);
}

function formatDateDisplay(value) {
  if (!value) return "";
  const text = String(value);
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(text)) return text;
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : text;
}

function toStorageDate(value) {
  if (!value) return "";
  const text = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const match = text.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return match ? `${match[3]}-${match[2]}-${match[1]}` : text;
}

function dateTimestamp(value) {
  const timestamp = Date.parse(`${toStorageDate(value)}T00:00:00`);
  return Number.isNaN(timestamp) ? 0 : timestamp;
}

function sortByNewestRequestDate(requests) {
  return [...requests].sort((a, b) => dateTimestamp(b.requestDate) - dateTimestamp(a.requestDate));
}

function normalizeStatus(status) {
  return statusAliases[status] || status || "";
}

function normalizeLoadedData(data) {
  data.requests = (data.requests || []).map((request) => ({
    ...request,
    status: normalizeStatus(request.status),
    items: getNormalizedItems(request.items)
  }));
  data.orders = (data.orders || []).map((order) => ({
    ...order,
    status: normalizeStatus(order.status),
    items: getNormalizedItems(order.items)
  }));
  data.receipts = (data.receipts || []).map((receipt) => ({
    ...receipt,
    condition: normalizeStatus(receipt.condition)
  }));
  data.payments = (data.payments || []).map((payment) => ({
    ...payment,
    status: normalizeStatus(payment.status)
  }));
  return data;
}

function getNormalizedItems(items = []) {
  return Array.isArray(items) ? items.map((item) => ({
    ...item,
    specification: item.specification || item.spec || ""
  })) : [];
}

function escapeXml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function formatItemsForExport(items) {
  return items.map((item) => (
    `${item.item || ""}${item.specification ? " - " + item.specification : ""} - ${item.quantity || 0} ${item.unit || ""} - ${formatMoney(item.estimatedPrice || 0)}`
  )).join("\n");
}

function formatQuotesForExport(tender) {
  return (tender.quotes || []).map((quote) => {
    const supplier = findSupplier(quote.supplierId);
    return [
      supplier?.name || "Không rõ",
      formatMoney(quote.price || 0),
      `${quote.deliveryDays || 0} ngày giao`,
      quote.paymentTerm ? `Thanh toán: ${quote.paymentTerm}` : "",
      quote.note || ""
    ].filter(Boolean).join(" - ");
  }).join("\n");
}

function downloadExcelFile(fileName, sheetName, headers, rows) {
  const safeSheetName = sheetName.replace(/[\\/?*[\]:]/g, " ").slice(0, 31);
  const headerXml = headers.map((header) => (
    `<Cell><Data ss:Type="String">${escapeXml(header)}</Data></Cell>`
  )).join("");
  const rowXml = rows.map((row) => (
    `<Row>${row.map((cell) => {
      const isNumber = typeof cell === "number" && Number.isFinite(cell);
      return `<Cell><Data ss:Type="${isNumber ? "Number" : "String"}">${escapeXml(cell)}</Data></Cell>`;
    }).join("")}</Row>`
  )).join("");
  const workbook = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:o="urn:schemas-microsoft-com:office:office"
  xmlns:x="urn:schemas-microsoft-com:office:excel"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Worksheet ss:Name="${escapeXml(safeSheetName)}">
    <Table>
      <Row>${headerXml}</Row>
      ${rowXml}
    </Table>
  </Worksheet>
</Workbook>`;
  const blob = new Blob([workbook], { type: "application/vnd.ms-excel;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(link.href);
}

function exportRequestsToExcel() {
  downloadExcelFile("danh-muc-giay-xin-mua.xls", "Giấy xin mua", [
    "Số giấy xin mua",
    "Ngày giấy",
    "Phòng ban",
    "Tên chung hàng hóa",
    "Danh sách mặt hàng",
    "Tổng tiền",
    "Lý do",
    "Trạng thái"
  ], state.requests.filter(r => recordInPeriod(r, 'requests')).map((request) => [
    request.code,
    formatDateDisplay(request.requestDate),
    request.department,
    getRequestGoodsName(request),
    formatItemsForExport(getRequestItems(request)),
    getRequestTotal(request),
    request.reason || "",
    request.status || ""
  ]));
}

function exportTendersToExcel() {
  downloadExcelFile("danh-muc-ket-qua-dau-thau.xls", "Kết quả đấu thầu", [
    "Ngày đấu thầu",
    "Số giấy xin mua",
    "Phòng ban",
    "Danh sách mặt hàng",
    "Tổng tiền giấy xin mua",
    "NCC được chọn",
    "Giá chọn",
    "Thời gian giao",
    "Thời gian thanh toán",
    "Tất cả báo giá",
    "Lý do chọn",
    "Trạng thái"
  ], state.tenders.filter(r => recordInPeriod(r, 'tenders')).map((tender) => {
    const request = findRequest(tender.requestId);
    const selectedQuote = getSelectedTenderQuote(tender);
    const supplier = findSupplier(tender.selectedSupplierId);
    return [
      formatDateDisplay(tender.tenderDate),
      request?.code || "",
      request?.department || "",
      request ? formatItemsForExport(getRequestItems(request)) : "",
      request ? getRequestTotal(request) : 0,
      supplier?.name || "",
      selectedQuote?.price || 0,
      selectedQuote?.deliveryDays ? `${selectedQuote.deliveryDays} ngày` : "",
      selectedQuote?.paymentTerm || "",
      formatQuotesForExport(tender),
      tender.selectionReason || "",
      tender.status || ""
    ];
  }));
}

function exportOrdersToExcel() {
  downloadExcelFile("danh-muc-hop-dong-mua-hang.xls", "Hợp đồng mua hàng", [
    "Số hợp đồng",
    "Ngày đặt",
    "Ngày giao dự kiến",
    "Nhà cung cấp",
    "Số giấy xin mua",
    "Danh sách mặt hàng",
    "Tổng tiền hàng chưa thuế",
    "Tiền chiết khấu",
    "Tiền thuế VAT",
    "Tổng tiền hàng",
    "Trạng thái"
  ], state.orders.filter(r => recordInPeriod(r, 'orders')).map((order) => {
    const supplier = findSupplier(order.supplierId);
    const request = findRequest(order.requestId);
    return [
      order.contractNo || order.code,
      formatDateDisplay(order.orderDate),
      formatDateDisplay(order.expectedDate),
      supplier?.name || "",
      request?.code || "",
      formatItemsForExport(getOrderItems(order)),
      calculateAmounts(getOrderItems(order)).subtotalAmount,
      -Math.abs(Number(order.discountAmount) || 0),
      Number(order.vatAmount) || 0,
      getOrderTotal(order),
      order.status || ""
    ];
  }));
}

function exportSuppliersToExcel() {
  downloadExcelFile("danh-sach-nha-cung-cap.xls", "Nhà cung cấp", [
    "Tên nhà cung cấp",
    "Mã số thuế",
    "Nhóm hàng",
    "Người liên hệ",
    "Số điện thoại",
    "Email"
  ], state.suppliers.map((supplier) => [
    supplier.name || "",
    supplier.taxCode || "",
    supplier.category || "",
    supplier.contact || "",
    supplier.phone || "",
    supplier.email || ""
  ]));
}

function exportData(kind) {
  const handlers = {
    requests: exportRequestsToExcel,
    tenders: exportTendersToExcel,
    orders: exportOrdersToExcel,
    suppliers: exportSuppliersToExcel
  };
  handlers[kind]?.();
}

function collectUnitsFromData(data) {
  const units = [];
  const collections = [
    ...(data.requests || []),
    ...(data.orders || [])
  ];
  collections.forEach((record) => {
    (record.items || []).forEach((item) => {
      if (item.unit) units.push(item.unit);
    });
  });
  return units;
}

function makeId(prefix) {
  return prefix + "-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function makeCode(prefix, collection) {
  return `${prefix}-2606-${String(collection.length + 1).padStart(3, "0")}`;
}

function currentDateValue() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function rememberUnit(unit) {
  const nextUnit = String(unit || "").trim();
  if (!nextUnit) return;
  if (!state.units.some((item) => item.toLowerCase() === nextUnit.toLowerCase())) {
    state.units.push(nextUnit);
  }
}

function renderUnitOptions() {
  document.getElementById("unitOptions").innerHTML = [...state.units]
    .sort((a, b) => a.localeCompare(b, "vi"))
    .map((unit) => `<option value="${unit}"></option>`)
    .join("");
}

function getRequestItems(request) {
  if (Array.isArray(request.items) && request.items.length) {
    return request.items.map((item) => {
      const quantity = Number(item.quantity) || 0;
      const oldAmount = Number(item.estimatedPrice) || 0;
      const unitPrice = item.unitPrice !== undefined ? Number(item.unitPrice) : (quantity ? oldAmount / quantity : 0);
      return {
        ...item,
        specification: item.specification || "",
        quantity,
        unitPrice,
        estimatedPrice: quantity * unitPrice || oldAmount
      };
    });
  }
  if (!request.item) return [];
  const quantity = Number(request.quantity) || 0;
  const oldAmount = Number(request.estimatedPrice) || 0;
  return [{
    item: request.item,
    specification: request.specification || "",
    quantity,
    unit: request.unit || "",
    unitPrice: quantity ? oldAmount / quantity : 0,
    estimatedPrice: oldAmount
  }];
}

function getOrderItems(order) {
  if (Array.isArray(order.items) && order.items.length) return order.items;
  const request = findRequest(order.requestId);
  return request ? getRequestItems(request) : [];
}

function calculateAmounts(items, discount = 0, vat = 0) {
  const subtotalAmount = items.reduce((sum, item) => sum + Number(item.estimatedPrice || 0), 0);
  const discountAmount = -Math.abs(Number(discount) || 0);
  const vatAmount = Math.max(0, Number(vat) || 0);
  return { subtotalAmount, discountAmount, vatAmount, totalAmount: subtotalAmount + discountAmount + vatAmount };
}

function getOrderTotal(order) {
  const items = getOrderItems(order);
  if (!items.length) return Number(order.totalAmount || 0);
  return calculateAmounts(items, order.discountAmount, order.vatAmount).totalAmount;
}

function updateDocumentTotals(prefix) {
  const form = document.getElementById(prefix + 'Modal');
  const amounts = calculateAmounts(collectEditableItems(prefix + 'Items'), parseNumber(form.elements.discountAmount.value), parseNumber(form.elements.vatAmount.value));
  document.getElementById(prefix + 'Subtotal').textContent = formatMoney(amounts.subtotalAmount);
  document.getElementById(prefix + 'TotalAmount').textContent = formatMoney(amounts.totalAmount);
  return amounts;
}

function fillDocumentAmounts(prefix, record = {}) {
  record = record || {};
  const form = document.getElementById(prefix + 'Modal');
  form.elements.discountAmount.value = record.discountAmount ? '-' + formatNumber(record.discountAmount) : '';
  form.elements.vatAmount.value = formatNumber(record.vatAmount);
  updateDocumentTotals(prefix);
}

function updateReceiptOrderPreview() {
  const order = findOrder(document.getElementById('receiptOrderSelect').value);
  document.getElementById('receiptGoodsName').value = getRequestGoodsName(requestForOrder(order));
  const button = document.getElementById('receiptViewOrder');
  const preview = document.getElementById('receiptOrderPreview');
  button.disabled = !order;
  button.setAttribute('aria-expanded', 'false');
  button.textContent = 'Mở Hợp đồng mua hàng';
  preview.hidden = true;
  preview.innerHTML = '';
  if (!order) return;
  const supplier = findSupplier(order.supplierId);
  const items = getOrderItems(order);
  const amounts = calculateAmounts(items, order.discountAmount, order.vatAmount);
  preview.innerHTML = `<h4>Hợp đồng mua hàng</h4>
    <p>Số hợp đồng: <strong>${escapeXml(order.contractNo || order.code || '')}</strong> · Ngày hợp đồng: ${escapeXml(formatDateDisplay(order.orderDate))} · Ngày giao dự kiến: ${escapeXml(formatDateDisplay(order.expectedDate))}</p>
    <p>Nhà cung cấp: ${escapeXml(supplier?.name || 'Chưa ghi nhận')} · Mã số thuế: ${escapeXml(supplier?.taxCode || 'Chưa ghi nhận')}</p>
    <div class="table-wrap"><table><thead><tr><th>Mặt hàng</th><th>Quy cách</th><th>Số lượng</th><th>Đơn vị</th><th>Đơn giá</th><th>Thành tiền</th></tr></thead><tbody>
    ${items.map(item => `<tr><td>${escapeXml(item.item)}</td><td>${escapeXml(item.specification || '')}</td><td>${escapeXml(item.quantity)}</td><td>${escapeXml(item.unit)}</td><td>${formatMoney(item.unitPrice)}</td><td>${formatMoney(item.estimatedPrice)}</td></tr>`).join('') || '<tr><td colspan="6">Hợp đồng cũ chưa có danh mục chi tiết.</td></tr>'}
    </tbody></table></div>
    <p>Tiền hàng chưa thuế: ${items.length ? formatMoney(amounts.subtotalAmount) : 'Chưa ghi nhận'} · Tiền chiết khấu: ${formatMoney(amounts.discountAmount)} · Tiền thuế VAT: ${formatMoney(amounts.vatAmount)}</p>
    <p><strong>Tổng tiền hàng: ${formatMoney(getOrderTotal(order))}</strong> · Trạng thái: ${escapeXml(order.status || '')}</p>`;
}

function fillReceiptFromOrder() {
  const order = findOrder(document.getElementById('receiptOrderSelect').value);
  fillEditableItems('receiptItems', order ? getOrderItems(order) : []);
  fillDocumentAmounts('receipt', order);
  updateReceiptOrderPreview();
}

function openEditReceipt(id) {
  const receipt = state.receipts.find(item => item.id === id);
  if (!receipt) return;
  showOnlyModal('receiptModal');
  editingReceiptId = id;
  fillReceiptOrderOptions(receipt.orderId);
  const form = document.getElementById('receiptModal');
  form.elements.orderId.value = receipt.orderId;
  form.elements.receivedDate.value = formatDateDisplay(receipt.receivedDate);
  for (const field of ['acceptanceChair', 'condition', 'conclusion']) form.elements[field].value = receipt[field] || '';
  fillEditableItems('receiptItems', receipt.items || []);
  fillDocumentAmounts('receipt', receipt);
  updateReceiptOrderPreview();
}

function getRequestGoodsName(request) {
  if (!request) return '';
  if (String(request.goodsName || '').trim()) return request.goodsName.trim();
  const items = getRequestItems(request);
  return (items[0]?.item || '') + (items.length > 1 ? ' và các mặt hàng khác' : '');
}
function requestForOrder(order) {
  return findRequest(order?.requestId) || findRequest(findTender(order?.tenderId)?.requestId);
}
function getRequestTotal(request) {
  return getRequestItems(request).reduce((sum, item) => sum + Number(item.estimatedPrice || 0), 0);
}

function getRequestItemSummary(request) {
  const items = getRequestItems(request);
  if (!items.length) return "Chưa có mặt hàng";

  const first = items[0];
  const specification = first.specification ? `<br><small>${escapeXml(first.specification)}</small>` : "";
  const suffix = items.length > 1 ? `<br><small>+${items.length - 1} mặt hàng khác</small>` : "";
  return `${escapeXml(first.item)}${specification}<br><small>${escapeXml(first.quantity)} ${escapeXml(first.unit)}</small>${suffix}`;
}

function getRequestSelectText(request) {
  const items = getRequestItems(request);
  const firstName = items[0]?.item || "Chưa có mặt hàng";
  return items.length > 1 ? `${firstName} +${items.length - 1}` : firstName;
}

function findSupplier(id) {
  return state.suppliers.find((supplier) => supplier.id === id);
}

function findRequest(id) {
  return state.requests.find((request) => request.id === id);
}

function findOrder(id) {
  return state.orders.find((order) => order.id === id);
}

function findTender(id) {
  return state.tenders.find((tender) => tender.id === id);
}

function findTenderByRequest(requestId) {
  return state.tenders.find((tender) => tender.requestId === requestId && tender.selectedSupplierId);
}

function getSelectedTenderQuote(tender) {
  return tender?.quotes?.find((quote) => quote.supplierId === tender.selectedSupplierId);
}

function statusBadge(status) {
  return `<span class="status ${statusClass[status] || "progress"}">${escapeXml(status)}</span>`;
}

function render() {
  renderCloudStatus();
  renderUnitOptions();
  renderDashboard();
  renderRequests();
  renderTenders();
  renderOrders();
  renderSuppliers();
  renderReceipts();
  renderPayments();
  fillSelects();
  setupMainSearches();
  applyMainSearches();
  refreshReportOptions();
  renderReport();
  renderInquiry();
}

function normalizeSearchText(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd').replace(/Đ/g, 'D').toLocaleLowerCase('vi').replace(/\s+/g, ' ').trim();
}

function setupMainSearches() {
  document.querySelectorAll('.view').forEach(view => {
    if (['reportsView', 'inquiryView'].includes(view.id) || view.querySelector('.main-search')) return;
    const name = view.id.replace(/View$/, '');
    const form = document.createElement('form');
    form.className = 'main-search';
    form.setAttribute('role', 'search');
    form.setAttribute('aria-label', 'Tìm kiếm ' + viewTitles[name]);
    const label = document.createElement('label');
    label.htmlFor = name + 'Search';
    label.textContent = 'Từ khóa';
    const input = document.createElement('input');
    input.type = 'search'; input.id = label.htmlFor;
    input.placeholder = name === 'dashboard' ? 'Tìm trong Cần xử lý và chi phí…' : 'Nhập mã, tên, phòng ban, nội dung…';
    input.autocomplete = 'off';
    const submit = document.createElement('button');
    submit.type = 'submit'; submit.className = 'primary-button'; submit.textContent = 'Tìm kiếm';
    const clear = document.createElement('button');
    clear.type = 'button'; clear.className = 'ghost-button'; clear.textContent = 'Xóa tìm kiếm';
    const status = document.createElement('span');
    status.className = 'search-status'; status.setAttribute('role', 'status');
    form.append(label, input, submit, clear, status);
    form.addEventListener('submit', event => {
      event.preventDefault(); form.dataset.query = input.value; applyMainSearches();
    });
    clear.addEventListener('click', () => {
      input.value = ''; form.dataset.query = ''; applyMainSearches(); input.focus();
    });
    input.addEventListener('input', () => {
      if (!input.value) { form.dataset.query = ''; applyMainSearches(); }
    });
    view.prepend(form);
  });
}

function mainSearchRecords(name) {
  if (name === 'requests') return sortByNewestRequestDate(state.requests);
  return state[name] || [];
}

function mainSearchRecordText(record, name) {
  // Include full item descriptions and linked documents, even if the table
  // displays only a summary of them. This never changes the saved records.
  const order = name === 'receipts' || name === 'payments' ? findOrder(record.orderId) : name === 'orders' ? record : null;
  const request = findRequest(record.requestId || order?.requestId || findTender(order?.tenderId)?.requestId);
  const supplier = findSupplier(record.supplierId || record.selectedSupplierId || order?.supplierId);
  return JSON.stringify([record, request, supplier]);
}

function applyMainSearches() {
  const tables = { requests: 'requestsTable', tenders: 'tendersTable', orders: 'ordersTable',
    suppliers: 'supplierCards', receipts: 'receiptsTable', payments: 'paymentsTable' };
  document.querySelectorAll('.view').forEach(view => {
    const form = view.querySelector('.main-search');
    if (!form) return;
    const name = view.id.replace(/View$/, '');
    const terms = normalizeSearchText(form.dataset.query).split(' ').filter(Boolean);
    const records = mainSearchRecords(name);
    const rows = name === 'dashboard'
      ? [...view.querySelectorAll('.timeline-item, .bar-row')]
      : [...document.getElementById(tables[name]).children].filter(row => !row.querySelector('[colspan]'));
    let matches = 0;
    rows.forEach((row, index) => {
      const cells = name === 'dashboard' ? row : [...row.cells].slice(0, -1);
      const visibleText = name === 'dashboard' ? cells.textContent : cells.map(cell => cell.textContent).join(' ');
      const text = normalizeSearchText(visibleText + ' ' + (name === 'dashboard' ? '' : mainSearchRecordText(records[index] || {}, name)));
      const type = name === 'payments' ? document.getElementById('paymentTypeFilter').value : '';
      row.hidden = (name !== 'dashboard' && !recordInPeriod(records[index], name)) || !terms.every(term => text.includes(term)) || !!(type && (isOtherPayment(records[index]) ? 'other' : 'contract') !== type);
      if (!row.hidden) matches++;
    });
    form.querySelector('.search-status').textContent = (terms.length || periodActive())
      ? (matches ? `${matches}/${rows.length} kết quả` : 'Không tìm thấy dữ liệu phù hợp.') + (name === 'dashboard' ? ' · Số liệu tổng hợp giữ nguyên.' : '')
      : '';
  });
}

function renderDashboard() {
  const requests = state.requests.filter(r => recordInPeriod(r, 'requests'));
  const orders = state.orders.filter(r => recordInPeriod(r, 'orders'));
  const payments = state.payments.filter(r => dateInPeriod(r.documentDate));
  const pendingRequests = requests.filter((request) => request.status === "Chờ duyệt").length;
  const activeOrders = orders.filter((order) => order.status !== "Đã nhận").length;
  const totalSpend = orders.reduce((sum, order) => sum + Number(getOrderTotal(order)), 0);
  const otherSpend = payments.filter(isOtherPayment).reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const unpaid = state.payments.reduce((sum, payment) => sum + Math.max(0, Number(payment.amount) - paymentPaidAmount(payment)), 0);

  document.getElementById("metricsGrid").innerHTML = [
    ["Giấy xin mua chờ duyệt", pendingRequests, "Cần quản lý xử lý"],
    ["Hợp đồng đang theo dõi", activeOrders, "Hợp đồng chưa hoàn tất"],
    ["Tổng chi phí", formatMoney(totalSpend + otherSpend), "Hợp đồng và thanh toán khác"],
    ["Công nợ hiện tại", formatMoney(unpaid), "Toàn bộ thời gian"]
  ].map(([label, value, hint]) => `
    <article class="metric-card">
      <span>${label}</span>
      <strong>${value}</strong>
      <small>${hint}</small>
    </article>
  `).join("");

  const activities = [
    ...requests.filter((request) => request.status === "Chờ duyệt").map((request) => ({
      title: `${escapeXml(request.code)} đang chờ duyệt`,
      detail: `${escapeXml(request.department)} cần mua ${getRequestSelectText(request)}`,
      value: formatMoney(getRequestTotal(request))
    })),
    ...orders.filter((order) => order.status === "Đang giao").map((order) => ({
      title: `${order.contractNo || order.code} đang giao`,
      detail: findSupplier(order.supplierId)?.name || "Nhà cung cấp",
      value: formatDateDisplay(order.expectedDate)
    })),
    ...payments.filter((payment) => updatePaymentStatus(payment) !== "Đã thanh toán").map((payment) => ({
      title: `${payment.invoiceNo || payment.description || "Chứng từ"} cần thanh toán`,
      detail: isOtherPayment(payment) ? paymentSupplier(payment)?.name || payment.payeeName || "Thanh toán khác" : findOrder(payment.orderId)?.contractNo || findOrder(payment.orderId)?.code || "Hợp đồng",
      value: formatMoney(Math.max(0, payment.amount - paymentPaidAmount(payment)))
    }))
  ];

  document.getElementById("pendingCount").textContent = `${activities.length} việc`;
  document.getElementById("activityList").innerHTML = activities.length ? activities.map((item) => `
    <div class="timeline-item">
      <span class="timeline-dot"></span>
      <div>
        <p>${escapeXml(item.title)}</p>
        <span>${escapeXml(item.detail)}</span>
      </div>
      <strong>${escapeXml(item.value)}</strong>
    </div>
  `).join("") : `<p>Không có việc cần xử lý.</p>`;

  const spendBySupplier = state.suppliers.map((supplier) => {
    const total = orders
      .filter((order) => order.supplierId === supplier.id)
      .reduce((sum, order) => sum + Number(getOrderTotal(order)), 0) + payments.filter(p => isOtherPayment(p) && p.supplierId === supplier.id).reduce((sum, p) => sum + Number(p.amount || 0), 0);
    return { supplier, total };
  }).filter((row) => row.total > 0)
    .sort((a, b) => b.total - a.total || a.supplier.name.localeCompare(b.supplier.name, 'vi'));
  const displayedSupplierSpend = spendBySupplier.slice(0, 25);
  if (spendBySupplier.length > 25) {
    displayedSupplierSpend.push({
      supplier: { name: 'Các nhà cung cấp khác' },
      total: spendBySupplier.slice(25).reduce((sum, row) => sum + row.total, 0)
    });
  }
  const maxSpend = Math.max(...displayedSupplierSpend.map((row) => row.total), 1);

  document.getElementById("supplierSpend").innerHTML = displayedSupplierSpend.length ? displayedSupplierSpend.map(({ supplier, total }) => `
    <div class="bar-row">
      <div class="bar-meta">
        <strong>${escapeXml(supplier.name)}</strong>
        <span>${formatMoney(total)}</span>
      </div>
      <div class="bar-track"><div class="bar-fill" style="width: ${(total / maxSpend) * 100}%"></div></div>
    </div>
  `).join("") : `<p>Chưa có dữ liệu chi phí.</p>`;

  const departments = new Map();
  for (const order of orders) {
    const request = findRequest(order.requestId) || findRequest(findTender(order.tenderId)?.requestId);
    const department = String(request?.department || '').trim() || 'Chưa xác định phòng ban';
    const amount = Number(getOrderTotal(order));
    departments.set(department, (departments.get(department) || 0) + (Number.isFinite(amount) ? amount : 0));
  }
  for (const payment of payments.filter(isOtherPayment)) {
    const department = payment.department || 'Chưa xác định phòng ban';
    departments.set(department, (departments.get(department) || 0) + Number(payment.amount || 0));
  }
  const departmentTotals = [...departments].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'vi'));
  const maxDepartmentSpend = Math.max(...departmentTotals.map(([, total]) => Math.abs(total)), 1);
  document.getElementById('departmentSpend').innerHTML = departmentTotals.length ? departmentTotals.map(([department, total]) => `
    <div class="bar-row">
      <div class="bar-meta"><strong>${escapeXml(department)}</strong><span>${formatMoney(total)}</span></div>
      <div class="bar-track"><div class="bar-fill" style="width: ${Math.abs(total) / maxDepartmentSpend * 100}%"></div></div>
    </div>
  `).join('') : '<p>Chưa có dữ liệu chi phí theo phòng ban.</p>';
}

function renderRequests() {
  document.getElementById("requestsTable").innerHTML = sortByNewestRequestDate(state.requests).map((request) => `
    <tr>
      <td><strong>${escapeXml(request.code)}</strong></td>
      <td>${escapeXml(formatDateDisplay(request.requestDate))}</td>
      <td>${escapeXml(request.department)}</td>
      <td>${getRequestGoodsName(request) ? `<strong>${escapeXml(getRequestGoodsName(request))}</strong><br><small>${getRequestItems(request).length} mặt hàng</small>` : getRequestItemSummary(request)}</td>
      <td>${formatMoney(getRequestTotal(request))}</td>
      <td>${statusBadge(request.status)}</td>
      <td>
        <div class="row-actions">
          <button class="mini-button" data-action="edit-request" data-id="${escapeXml(request.id)}" type="button">Sửa</button>
          <button class="mini-button" data-action="approve-request" data-id="${escapeXml(request.id)}" type="button">Duyệt</button>
          <button class="mini-button" data-action="reject-request" data-id="${escapeXml(request.id)}" type="button">Từ chối</button>
          <button class="mini-button danger-button" data-action="delete-request" data-id="${escapeXml(request.id)}" type="button">Xóa</button>
        </div>
      </td>
    </tr>
  `).join("");
}

function renderOrders() {
  document.getElementById("ordersTable").innerHTML = state.orders.map((order) => {
    const supplier = findSupplier(order.supplierId);
    const request = requestForOrder(order);
    return `
      <tr>
        <td><strong>${escapeXml(order.contractNo || order.code)}</strong></td>
        <td>${escapeXml(supplier?.name || "Không rõ")}</td>
        <td>${escapeXml(request?.code || "Không rõ")}</td>
        <td>${escapeXml(getRequestGoodsName(request) || '—')}</td>
        <td>${escapeXml(formatDateDisplay(order.expectedDate))}</td>
        <td>${formatMoney(getOrderTotal(order))}</td>
        <td>${statusBadge(order.status)}</td>
        <td>
          <div class="row-actions">
            <button class="mini-button" data-action="edit-order" data-id="${escapeXml(order.id)}" type="button">Sửa</button>
            <button class="mini-button" data-action="send-order" data-id="${escapeXml(order.id)}" type="button">Gửi NCC</button>
            <button class="mini-button" data-action="receive-order" data-id="${escapeXml(order.id)}" type="button">Đã nhận</button>
          </div>
        </td>
      </tr>
    `;
  }).join("");
}

function renderTenders() {
  document.getElementById("tendersTable").innerHTML = state.tenders.map((tender) => {
    const request = findRequest(tender.requestId);
    const supplier = findSupplier(tender.selectedSupplierId);
    const selectedQuote = getSelectedTenderQuote(tender);
    return `
      <tr><td>${escapeXml(formatDateDisplay(tender.tenderDate) || "Chưa có ngày")}</td>
        <td><strong>${escapeXml(request?.code || "Không rõ")}</strong><br><small>${escapeXml(request?.department || "")}</small></td>
        <td>${escapeXml(getRequestGoodsName(request) || '—')}</td>
        <td>${tender.quotes?.length || 0}</td>
        <td>${escapeXml(supplier?.name || "Chưa chọn")}</td>
        <td>${selectedQuote ? formatMoney(selectedQuote.price) : ""}</td>
        <td>${escapeXml(tender.selectionReason || "")}</td>
        <td>${statusBadge(tender.status || "Đang đánh giá")}</td>
        <td>
          <div class="row-actions">
            <button class="mini-button" data-action="edit-tender" data-id="${escapeXml(tender.id)}" type="button">Sửa</button>
            <button class="mini-button danger-button" data-action="delete-tender" data-id="${escapeXml(tender.id)}" type="button">Xóa</button>
          </div>
        </td>
      </tr>
    `;
  }).join("");
}

function normalizeTaxCode(value) {
  return String(value || "").replace(/\s/g, "").toUpperCase();
}

function renderSuppliers() {
  document.getElementById("supplierCards").innerHTML = state.suppliers.map((supplier, index) => `
    <tr>
      <td>${index + 1}</td>
      <td><strong>${escapeXml(supplier.name)}</strong></td>
      <td>${escapeXml(supplier.taxCode || '—')}</td>
      <td>${escapeXml(supplier.category || '—')}</td>
      <td>${escapeXml(supplier.contact || '—')}</td>
      <td class="supplier-phone">${escapeXml(supplier.phone || '—')}</td>
      <td>${escapeXml(supplier.email || '—')}</td>
      <td><div class="row-actions">
        <button class="mini-button" data-action="edit-supplier" data-id="${escapeXml(supplier.id)}" type="button">Sửa</button>
        <button class="mini-button danger-button" data-action="delete-supplier" data-id="${escapeXml(supplier.id)}" type="button">Xóa</button>
      </div></td>
    </tr>
  `).join("") || '<tr><td colspan="8" class="empty-suppliers">Chưa có nhà cung cấp. Chọn “Thêm nhà cung cấp” để tạo mới.</td></tr>';
}

function renderReceipts() {
  document.getElementById("receiptsTable").innerHTML = state.receipts.map((receipt) => {
    const order = findOrder(receipt.orderId);
    return `
      <tr>
        <td><strong>${escapeXml(order?.contractNo || order?.code || "Không rõ")}</strong></td>
        <td>${escapeXml(getRequestGoodsName(requestForOrder(order)) || '—')}</td>
        <td>${escapeXml(formatDateDisplay(receipt.receivedDate))}</td>
        <td>${escapeXml(receipt.acceptanceChair || '')}</td>
        <td>${receipt.items ? receipt.items.map(item => escapeXml(item.item) + ': ' + escapeXml(item.quantity) + ' ' + escapeXml(item.unit)).join('<br>') : escapeXml(receipt.receivedQty + ' (dữ liệu cũ)')}</td>
        <td>${receipt.totalAmount != null ? formatMoney(receipt.totalAmount) : '—'}</td>
        <td>${statusBadge(receipt.condition)}</td>
        <td>${escapeXml(receipt.conclusion || '')}${receipt.note ? '<br>' + escapeXml(receipt.note) : ''}</td>
        <td><button class="mini-button" data-action="edit-receipt" data-id="${escapeXml(receipt.id)}" type="button">Xem / Sửa</button></td>
      </tr>
    `;
  }).join("");
}

let pendingPaymentPayee = null;
function setPaymentType() {
  const form = document.getElementById('paymentModal');
  const other = form.elements.paymentType.value === 'other';
  document.getElementById('paymentContractFields').hidden = other;
  document.getElementById('paymentContractFields').disabled = other;
  document.getElementById('paymentOtherFields').hidden = !other;
  document.getElementById('paymentOtherFields').disabled = !other;
  form.elements.invoiceNo.required = !other;
  form.elements.invoiceDate.required = !other;
  form.elements.dueDate.readOnly = !other;
  updatePaymentReceipt();
}
function selectPaymentPayee(supplier) {
  document.getElementById('paymentPayeeId').value = supplier.id || '';
  document.getElementById('paymentPayeeName').value = supplier.name || '';
  document.getElementById('paymentPayeeTax').value = supplier.taxCode || '';
}
document.getElementById('paymentType').addEventListener('change', setPaymentType);
document.getElementById('paymentTypeFilter').addEventListener('change', applyMainSearches);
document.getElementById('paymentChoosePayee').addEventListener('click', () => {
  openTenderSupplierPicker(null);
  supplierPickerCallback = selectPaymentPayee;
});
document.getElementById('paymentChooseDepartment').addEventListener('click', () => {
  departmentTarget = 'paymentDepartment';
  document.getElementById('departmentQuery').value = '';
  renderDepartmentPicker();
  document.getElementById('departmentPicker').showModal();
  document.getElementById('departmentQuery').focus();
});
document.getElementById('paymentAddPayee').addEventListener('click', () => {
  document.getElementById('paymentPayeeAddForm').reset();
  document.getElementById('paymentPayeeAddError').textContent = '';
  document.getElementById('paymentPayeeAdd').showModal();
});
document.getElementById('closePaymentPayeeAdd').addEventListener('click', () => document.getElementById('paymentPayeeAdd').close());
document.getElementById('paymentPayeeAddForm').addEventListener('submit', event => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.currentTarget));
  const name = data.name.trim(), taxCode = normalizeTaxCode(data.taxCode);
  if (!name) { document.getElementById('paymentPayeeAddError').textContent = 'Vui lòng nhập tên người nhận tiền.'; return; }
  const existing = state.suppliers.find(s => taxCode ? normalizeTaxCode(s.taxCode) === taxCode : !s.taxCode && normalizeSearchText(s.name) === normalizeSearchText(name));
  pendingPaymentPayee = existing ? null : {id:makeId('sup'),name,taxCode,category:'Khác',contact:'',phone:'',email:''};
  selectPaymentPayee(existing || pendingPaymentPayee);
  document.getElementById('paymentPayeeAdd').close();
});
function isOtherPayment(payment) { return payment.paymentType === 'other'; }
function paymentSupplier(payment) { return findSupplier(isOtherPayment(payment) ? payment.supplierId : findOrder(payment.orderId)?.supplierId); }
function paymentDepartment(payment) {
  const order = findOrder(payment.orderId);
  return isOtherPayment(payment) ? payment.department || '' : (findRequest(order?.requestId) || findRequest(findTender(order?.tenderId)?.requestId))?.department || '';
}
function renderPayments() {
  document.getElementById("paymentsTable").innerHTML = state.payments.map((payment) => {
    const order = findOrder(payment.orderId);
    return `
      <tr>
        <td>${isOtherPayment(payment) ? 'Thanh toán khác' : 'Theo hợp đồng mua hàng'}</td>
        <td>${escapeXml(paymentSupplier(payment)?.name || payment.payeeName || '—')}</td>
        <td>${escapeXml(paymentDepartment(payment) || '—')}</td>
        <td>${escapeXml(formatDateDisplay(payment.documentReceivedDate))}</td>
        <td>${escapeXml(formatDateDisplay(payment.documentDate))}</td>
        <td>${formatMoney(payment.amount)}</td>
        <td>${escapeXml(order?.contractNo || order?.code || (isOtherPayment(payment) ? "—" : "Không rõ"))}</td>
        <td><strong>${escapeXml(payment.invoiceNo)}</strong></td>
        <td>${escapeXml(formatDateDisplay(payment.invoiceDate))}</td>
        <td>${escapeXml(payment.description || '')}</td>
        <td>${escapeXml(formatDateDisplay(payment.dueDate))}</td>
        <td>${escapeXml(formatDateDisplay(payment.paymentDate))}</td>
        <td>${statusBadge(updatePaymentStatus(payment))}</td>
        <td>
          <div class="row-actions">
            <button class="mini-button" data-action="edit-payment" data-id="${escapeXml(payment.id)}" type="button">Sửa</button>
            <button class="mini-button danger-button" data-action="delete-payment" data-id="${escapeXml(payment.id)}" type="button">Xóa</button>
          </div>
        </td>
      </tr>
    `;
  }).join("");
}

function fillSelects() {
  fillTenderRequestOptions();
  fillOrderTenderOptions();
  document.getElementById("orderSupplierSelect").innerHTML = state.suppliers.map((supplier) => (
    `<option value="${escapeXml(supplier.id)}">${escapeXml(supplier.name)}</option>`
  )).join("");

  fillReceiptOrderOptions();
  fillPaymentOrderOptions();
}

function fillPaymentOrderOptions() {
  const used = new Set(state.payments.filter(p => p.id !== editingPaymentId).map(p => p.orderId));
  const orders = state.orders.filter(order => !used.has(order.id));
  document.getElementById('paymentOrderSelect').innerHTML = orders.map(order =>
    `<option value="${escapeXml(order.id)}">${escapeXml(order.contractNo || order.code)}</option>`
  ).join('') || '<option value="">Không còn hợp đồng chưa lập chứng từ thanh toán</option>';
  document.querySelector('#paymentModal [type="submit"]').disabled = !orders.length;
  updatePaymentReceipt();
}

function selectedPaymentReceipt() {
  const orderId = document.getElementById('paymentOrderSelect').value;
  return state.receipts.find(receipt => receipt.orderId === orderId);
}

function validReceiptAmount(receipt) {
  return receipt && receipt.totalAmount !== null && receipt.totalAmount !== undefined &&
    receipt.totalAmount !== '' && Number.isFinite(Number(receipt.totalAmount)) && Number(receipt.totalAmount) >= 0;
}

function updatePaymentReceipt() {
  if (document.getElementById('paymentType').value === 'other') { document.querySelector('#paymentModal [type="submit"]').disabled = false; return; }
  const order = findOrder(document.getElementById('paymentOrderSelect').value);
  const supplier = findSupplier(order?.supplierId);
  const receipt = selectedPaymentReceipt();
  document.getElementById('paymentSupplierName').value = supplier?.name || '';
  document.getElementById('paymentSupplierTaxCode').value = supplier?.taxCode || 'Chưa có mã số thuế';
  document.getElementById('paymentReceiptAmount').value = validReceiptAmount(receipt) ? formatMoney(receipt.totalAmount) : 'Chưa có số tiền nghiệm thu';
  document.getElementById('paymentReceiptCondition').value = receipt?.condition || 'Chưa nghiệm thu';
  document.getElementById('paymentReceiptConclusion').value = receipt?.conclusion || receipt?.note || '';
  document.getElementById('paymentReceiptHint').textContent = !receipt
    ? 'Hợp đồng chưa có biên bản nghiệm thu. Cần nghiệm thu trước khi lưu chứng từ thanh toán.'
    : !validReceiptAmount(receipt) ? 'Biên bản nghiệm thu chưa có tổng tiền hợp lệ. Hãy bổ sung tại mục Nghiệm thu hàng.'
    : 'Số tiền thanh toán lấy từ Tổng tiền hàng của biên bản nghiệm thu, đã gồm chiết khấu và VAT.';
  document.querySelector('#paymentModal [type="submit"]').disabled = !order || !validReceiptAmount(receipt);
  const button = document.getElementById('paymentViewReceipt');
  button.disabled = !receipt;
  button.setAttribute('aria-expanded', 'false');
  button.textContent = 'Mở biên bản nghiệm thu';
  const preview = document.getElementById('paymentReceiptPreview');
  preview.hidden = true;
  preview.innerHTML = receipt ? `<h4>Biên bản Nghiệm thu hàng</h4>
    <p>Hợp đồng: <strong>${escapeXml(order?.contractNo || order?.code || '')}</strong> · Ngày nhận: ${escapeXml(formatDateDisplay(receipt.receivedDate))}</p>
    <p>Chủ nhiệm nghiệm thu: ${escapeXml(receipt.acceptanceChair || 'Chưa ghi nhận')}</p>
    <div class="table-wrap"><table><thead><tr><th>Mặt hàng</th><th>Quy cách</th><th>Số lượng</th><th>Đơn vị</th><th>Đơn giá</th><th>Thành tiền</th></tr></thead><tbody>
    ${(receipt.items || []).map(item => `<tr><td>${escapeXml(item.item)}</td><td>${escapeXml(item.specification || '')}</td><td>${escapeXml(item.quantity)}</td><td>${escapeXml(item.unit)}</td><td>${formatMoney(item.unitPrice)}</td><td>${formatMoney(item.estimatedPrice)}</td></tr>`).join('') || '<tr><td colspan="6">Biên bản cũ chưa có danh mục chi tiết.</td></tr>'}
    </tbody></table></div>
    <p>Tiền hàng chưa thuế: ${receipt.subtotalAmount == null ? 'Chưa ghi nhận' : formatMoney(receipt.subtotalAmount)} · Chiết khấu: ${formatMoney(receipt.discountAmount)} · VAT: ${formatMoney(receipt.vatAmount)}</p>
    <p><strong>Tổng tiền hàng: ${validReceiptAmount(receipt) ? formatMoney(receipt.totalAmount) : 'Chưa ghi nhận'}</strong></p>
    <p>Kết quả: ${escapeXml(receipt.condition || '')}</p><p class="receipt-conclusion">Kết luận: ${escapeXml(receipt.conclusion || receipt.note || '')}</p>` : '';
}

document.getElementById('paymentOrderSelect').addEventListener('change', updatePaymentReceipt);
document.getElementById('paymentViewReceipt').addEventListener('click', () => {
  const preview = document.getElementById('paymentReceiptPreview');
  preview.hidden = !preview.hidden;
  const button = document.getElementById('paymentViewReceipt');
  button.setAttribute('aria-expanded', String(!preview.hidden));
  button.textContent = preview.hidden ? 'Mở biên bản nghiệm thu' : 'Đóng biên bản nghiệm thu';
});

function fillReceiptOrderOptions(includeOrderId = "") {
  const recordedOrderIds = new Set(state.receipts.map((receipt) => receipt.orderId));
  const availableOrders = state.orders.filter((order) => (
    order.id === includeOrderId || !recordedOrderIds.has(order.id)
  ));
  document.getElementById("receiptOrderSelect").innerHTML = availableOrders.map((order) => (
    `<option value="${escapeXml(order.id)}">${escapeXml(order.contractNo || order.code)}</option>`
  )).join("") || '<option value="">Không còn hợp đồng chưa ghi nhận biên bản nghiệm thu</option>';
  document.querySelector('#receiptModal [type="submit"]').disabled = !availableOrders.length;
}

function fillTenderRequestOptions(includeRequestId = "") {
  const requestsWithTender = new Set(state.tenders.map((tender) => tender.requestId));
  const approvedRequests = sortByNewestRequestDate(state.requests).filter((request) => (
    request.status === "Đã duyệt" && (!requestsWithTender.has(request.id) || request.id === includeRequestId)
  ));
  const options = approvedRequests.map((request) => (
    `<option value="${escapeXml(request.id)}">${escapeXml(request.code)} - ${escapeXml(getRequestSelectText(request))}</option>`
  )).join("");
  document.getElementById("tenderRequestSelect").innerHTML = options || '<option value="">Không còn giấy xin mua đã duyệt chưa ghi kết quả</option>';
}

function fillOrderTenderOptions(includeTenderId = "") {
  const usedTenderIds = new Set(state.orders.map((order) => order.tenderId).filter(Boolean));
  const usedRequestIds = new Set(state.orders.map((order) => order.requestId).filter(Boolean));
  const availableTenders = state.tenders.filter((tender) => (
    tender.selectedSupplierId && (
      tender.id === includeTenderId || (!usedTenderIds.has(tender.id) && !usedRequestIds.has(tender.requestId))
    )
  ));
  document.getElementById("orderTenderSelect").innerHTML = availableTenders.map((tender) => {
    const request = findRequest(tender.requestId);
    const supplier = findSupplier(tender.selectedSupplierId);
    return `<option value="${escapeXml(tender.id)}">${escapeXml(request?.code || "Không rõ")} - ${escapeXml(supplier?.name || "NCC")}</option>`;
  }).join("") || '<option value="">Không còn kết quả đấu thầu chưa tạo hợp đồng mua hàng</option>';
}

function switchView(view) {
  document.querySelectorAll(".nav-item").forEach((item) => item.classList.toggle("active", item.dataset.view === view));
  document.querySelectorAll(".view").forEach((section) => section.classList.remove("active"));
  document.getElementById(`${view}View`).classList.add("active");
  document.getElementById("pageTitle").textContent = viewTitles[view];
  document.getElementById('periodFilter').hidden = view === 'inquiry';
}

function openModal(id) {
  document.getElementById("modalBackdrop").hidden = false;
  document.querySelectorAll(".modal").forEach((modal) => modal.classList.remove("active"));
  document.getElementById(id).classList.add("active");

  if (id === 'paymentModal') {
    editingPaymentId = null;
    pendingPaymentPayee = null;
    document.getElementById(id).reset();
    setPaymentType();
    document.getElementById('paymentModalTitle').textContent = 'Thêm chứng từ thanh toán';
    document.getElementById('paymentLegacyNote').hidden = true;
    fillPaymentOrderOptions();
    document.querySelector('#paymentModal [name="documentReceivedDate"]').value = formatDateDisplay(currentDateValue());
    document.querySelector('#paymentModal [name="documentDate"]').value = formatDateDisplay(currentDateValue());
    updatePaymentDueDate();
  }

  if (id === "requestModal") {
    editingRequestId = null;
    document.getElementById("requestModalTitle").textContent = "Tạo giấy xin mua hàng";
    document.getElementById("requestSubmitBtn").textContent = "Lưu giấy xin mua";
    document.getElementById("requestCodeInput").value = "";
    document.getElementById("requestDateInput").value = formatDateDisplay(currentDateValue());
    resetRequestItems();
  }

  if (id === "supplierModal") {
    editingSupplierId = null;
    supplierModalContext = null;
    document.getElementById("supplierModalTitle").textContent = "Thêm nhà cung cấp";
    document.getElementById("supplierSubmitBtn").textContent = "Lưu NCC";
  }

  if (id === "cloudModal") {
    document.querySelector('#cloudModal [name="supabaseUrl"]').value = cloudConfig.supabaseUrl || "";
    document.querySelector('#cloudModal [name="supabaseAnonKey"]').value = cloudConfig.supabaseAnonKey || "";
  }

  if (id === "tenderModal") {
    document.getElementById("tenderDate").value = currentDateValue();
    fillTenderRequestOptions();
    resetTenderQuotes();
    fillTenderRequestDetails();
  }

  if (id === "receiptModal") {
    editingReceiptId = null;
    document.getElementById('receiptModal').reset();
    fillReceiptOrderOptions();
    document.querySelector('#receiptModal [name="receivedDate"]').value = formatDateDisplay(currentDateValue());
    fillReceiptFromOrder();
  }

  if (id === "orderModal") {
    document.getElementById('orderModal').reset();
    document.getElementById('orderTenderSelect').required = true;
    editingOrderId = null;
    fillOrderTenderOptions();
    document.querySelector("#orderModal .modal-header h3").textContent = "Tạo hợp đồng mua hàng";
    document.getElementById("orderSubmitBtn").textContent = "Lưu hợp đồng";
    document.querySelector('#orderModal [name="orderDate"]').value = formatDateDisplay(currentDateValue());
    document.querySelector('#orderModal [name="expectedDate"]').value = "";
    applyTenderSuggestionToOrder();
  }
}

function closeModal() {
  editingPaymentId = null;
  editingReceiptId = null;
  document.getElementById("modalBackdrop").hidden = true;
  editingRequestId = null;
  editingOrderId = null;
  editingSupplierId = null;
  supplierModalContext = null;
  document.querySelectorAll(".modal").forEach((modal) => {
    modal.classList.remove("active");
    modal.reset();
  });
}

function showOnlyModal(id) {
  document.getElementById("modalBackdrop").hidden = false;
  document.querySelectorAll(".modal").forEach((modal) => modal.classList.remove("active"));
  document.getElementById(id).classList.add("active");
}

function editableItemTemplate() {
  return `
    <tr>
      <td><input name="item" required placeholder="Tên mặt hàng" /></td>
      <td><input name="specification" placeholder="Quy cách, model..." /></td>
      <td><input name="quantity" required min="1" type="number" /></td>
      <td><input name="unit" required list="unitOptions" placeholder="cái, hộp, kg..." /></td>
      <td><input name="unitPrice" required inputmode="numeric" placeholder="0" /></td>
      <td><input name="lineAmount" readonly tabindex="-1" /></td>
      <td><button class="icon-button remove-editable-item" type="button" title="Xóa dòng">x</button></td>
    </tr>
  `;
}

function addEditableItemRow(tbodyId, item = {}) {
  const tbody = document.getElementById(tbodyId);
  tbody.insertAdjacentHTML("beforeend", editableItemTemplate());
  const row = tbody.querySelector("tr:last-child");
  if (tbodyId === 'receiptItems') {
    row.querySelector('[name="quantity"]').min = '0';
    row.querySelector('[name="quantity"]').step = 'any';
  }
  row.querySelector('[name="item"]').value = item.item || "";
  row.querySelector('[name="specification"]').value = item.specification || "";
  row.querySelector('[name="quantity"]').value = item.quantity ?? "";
  row.querySelector('[name="unit"]').value = item.unit || "";
  row.querySelector('[name="unitPrice"]').value = item.unitPrice === 0 ? '0' : formatNumber(item.unitPrice);
  updateEditableItemRowTotal(row);
}

function fillEditableItems(tbodyId, items) {
  const tbody = document.getElementById(tbodyId);
  tbody.innerHTML = "";
  items.forEach((item) => addEditableItemRow(tbodyId, item));
  if (!items.length) addEditableItemRow(tbodyId);
}

function collectEditableItems(tbodyId) {
  return [...document.querySelectorAll(`#${tbodyId} tr`)].map((row) => {
    const quantity = Number(row.querySelector('[name="quantity"]').value);
    const unit = row.querySelector('[name="unit"]').value.trim();
    const unitPrice = parseNumber(row.querySelector('[name="unitPrice"]').value);
    rememberUnit(unit);
    return {
      item: row.querySelector('[name="item"]').value.trim(),
      specification: row.querySelector('[name="specification"]').value.trim(),
      quantity,
      unit,
      unitPrice,
      estimatedPrice: quantity * unitPrice
    };
  }).filter((item) => item.item);
}

function updateEditableItemRowTotal(row) {
  const quantity = Number(row.querySelector('[name="quantity"]').value || 0);
  const unitPrice = parseNumber(row.querySelector('[name="unitPrice"]').value);
  row.querySelector('[name="lineAmount"]').value = formatMoney(quantity * unitPrice);
}

function updateEditableItemsTotal(tbodyId, totalId) {
  const total = collectEditableItems(tbodyId).reduce((sum, item) => sum + Number(item.estimatedPrice || 0), 0);
  document.getElementById(totalId).textContent = formatMoney(total);
}

function paymentPaidAmount(payment) {
  return payment.paymentDate ? Number(payment.amount) : Number(payment.paidAmount || 0);
}

function updatePaymentStatus(payment) {
  if (payment.paymentDate) return 'Đã thanh toán';
  const paid = paymentPaidAmount(payment);
  if (paid > 0 && paid >= Number(payment.amount)) return 'Đã thanh toán';
  if (paid > 0) return 'Thanh toán một phần';
  return payment.dueDate && toStorageDate(payment.dueDate) < currentDateValue() ? 'Quá hạn' : 'Chưa thanh toán';
}

function validPaymentDate(value) {
  const iso = toStorageDate(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const date = new Date(iso + 'T00:00:00Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0,10) === iso;
}

function paymentDueDate(value) {
  if (!validPaymentDate(value)) return '';
  const date = new Date(toStorageDate(value) + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + 15);
  return date.toISOString().slice(0,10);
}

function updatePaymentDueDate(event) {
  const form = document.getElementById('paymentModal');
  if (form.elements.paymentType.value !== 'other' || event?.target === form.elements.documentReceivedDate || !form.elements.dueDate.value) form.elements.dueDate.value = formatDateDisplay(paymentDueDate(form.elements.documentReceivedDate.value));
  form.querySelectorAll('[data-payment-date]').forEach(input => input.setCustomValidity(
    !input.disabled && input.value && !validPaymentDate(input.value) ? 'Nhập ngày hợp lệ theo định dạng dd/MM/yyyy.' : ''
  ));
}

function openEditPayment(id) {
  const payment = state.payments.find(p => p.id === id);
  if (!payment) return;
  openModal('paymentModal');
  editingPaymentId = id;
  fillPaymentOrderOptions();
  const form = document.getElementById('paymentModal');
  document.getElementById('paymentModalTitle').textContent = 'Sửa chứng từ thanh toán';
  form.elements.paymentType.value = isOtherPayment(payment) ? 'other' : 'contract';
  setPaymentType();
  for (const key of ['orderId','invoiceNo','description']) form.elements[key].value = payment[key] ?? '';
  if (isOtherPayment(payment)) {
    selectPaymentPayee(paymentSupplier(payment) || {id:payment.supplierId,name:payment.payeeName,taxCode:payment.payeeTaxCode});
    form.elements.amount.value = formatNumber(payment.amount);
    form.elements.department.value = payment.department || '';
  }
  updatePaymentReceipt();
  for (const key of ['documentReceivedDate','documentDate','invoiceDate','paymentDate']) form.elements[key].value = formatDateDisplay(payment[key]);
  form.elements.dueDate.value = formatDateDisplay(payment.dueDate);
  updatePaymentDueDate();
  document.getElementById('paymentLegacyNote').hidden = !!payment.paymentDate || !Number(payment.paidAmount);
}

document.getElementById('paymentModal').addEventListener('input', updatePaymentDueDate);
document.getElementById('paymentModal').addEventListener('change', updatePaymentDueDate);

function requestItemTemplate() {
  return `
    <tr class="request-item-row">
      <td><input name="item" required placeholder="Tên mặt hàng cần mua" /></td>
      <td><input name="specification" placeholder="Quy cách, model..." /></td>
      <td><input name="quantity" required min="1" type="number" /></td>
      <td><input name="unit" required list="unitOptions" placeholder="cái, hộp, kg..." /></td>
      <td><input name="unitPrice" required inputmode="numeric" placeholder="0" /></td>
      <td><input name="lineAmount" readonly tabindex="-1" /></td>
      <td><button class="icon-button remove-request-item" type="button" title="Xóa dòng">x</button></td>
    </tr>
  `;
}

function addRequestItemRow(item = {}) {
  document.getElementById("requestItems").insertAdjacentHTML("beforeend", requestItemTemplate());
  const row = document.querySelector("#requestItems tr:last-child");
  row.querySelector('[name="item"]').value = item.item || "";
  row.querySelector('[name="specification"]').value = item.specification || "";
  row.querySelector('[name="quantity"]').value = item.quantity ?? "";
  row.querySelector('[name="unit"]').value = item.unit || "";
  row.querySelector('[name="unitPrice"]').value = formatNumber(item.unitPrice);
  updateRequestItemRowTotal(row);
  updateRequestEstimatedTotal();
}

function resetRequestItems() {
  document.getElementById("requestItems").innerHTML = "";
  addRequestItemRow();
}

function fillRequestItems(items) {
  document.getElementById("requestItems").innerHTML = "";
  items.forEach((item) => addRequestItemRow(item));
  if (!items.length) addRequestItemRow();
  updateRequestEstimatedTotal();
}

function openEditRequest(requestId) {
  const request = findRequest(requestId);
  if (!request) return;

  document.getElementById("modalBackdrop").hidden = false;
  document.querySelectorAll(".modal").forEach((modal) => modal.classList.remove("active"));
  document.getElementById("requestModal").classList.add("active");

  editingRequestId = requestId;
  document.getElementById("requestModalTitle").textContent = "Sửa giấy xin mua hàng";
  document.getElementById("requestSubmitBtn").textContent = "Cập nhật giấy xin mua";
  document.getElementById("requestCodeInput").value = request.code || "";
  document.getElementById("requestDateInput").value = formatDateDisplay(request.requestDate || currentDateValue());
  document.querySelector('#requestModal [name="department"]').value = request.department || "";
  document.getElementById("requestGoodsName").value = getRequestGoodsName(request);
  document.querySelector('#requestModal [name="reason"]').value = request.reason || "";
  fillRequestItems(getRequestItems(request));
}

function openSupplierFromOrder() {
  editingSupplierId = null;
  supplierModalContext = "order";
  document.getElementById("supplierModal").reset();
  document.getElementById("supplierModalTitle").textContent = "Thêm nhà cung cấp cho hợp đồng mua hàng";
  document.getElementById("supplierSubmitBtn").textContent = "Lưu và chọn NCC";
  showOnlyModal("supplierModal");
}

let tenderSupplierTargetIndex = null;
function openSupplierFromTender() {
  tenderSupplierTargetIndex = null;
  editingSupplierId = null;
  supplierModalContext = "tender";
  document.getElementById("supplierModal").reset();
  document.getElementById("supplierModalTitle").textContent = "Thêm nhà cung cấp cho kết quả đấu thầu";
  document.getElementById("supplierSubmitBtn").textContent = "Lưu và thêm báo giá";
  showOnlyModal("supplierModal");
}

function openEditSupplier(supplierId) {
  const supplier = findSupplier(supplierId);
  if (!supplier) return;

  editingSupplierId = supplierId;
  supplierModalContext = null;
  showOnlyModal("supplierModal");
  document.getElementById("supplierModalTitle").textContent = "Sửa nhà cung cấp";
  document.getElementById("supplierSubmitBtn").textContent = "Cập nhật NCC";
  document.querySelector('#supplierModal [name="name"]').value = supplier.name || "";
  document.querySelector('#supplierModal [name="taxCode"]').value = supplier.taxCode || "";
  document.querySelector('#supplierModal [name="category"]').value = supplier.category || "";
  document.querySelector('#supplierModal [name="contact"]').value = supplier.contact || "";
  document.querySelector('#supplierModal [name="phone"]').value = supplier.phone || "";
  document.querySelector('#supplierModal [name="email"]').value = supplier.email || "";
}

function deleteSupplier(supplierId) {
  const supplier = findSupplier(supplierId);
  if (!supplier) return;

  if (state.payments.some(payment => isOtherPayment(payment) && payment.supplierId === supplierId)) { alert('Nhà cung cấp đang được dùng trong chứng từ thanh toán. Không thể xóa.'); return; }
  const isConfirmed = window.confirm(`Bạn có chắc muốn xóa nhà cung cấp ${escapeXml(supplier.name)}?`);
  if (!isConfirmed) return;

  state.suppliers = state.suppliers.filter((item) => item.id !== supplierId);
  state.tenders.forEach((tender) => {
    tender.quotes = (tender.quotes || []).filter((quote) => quote.supplierId !== supplierId);
    if (tender.selectedSupplierId === supplierId) {
      tender.selectedSupplierId = tender.quotes[0]?.supplierId || "";
      tender.status = tender.selectedSupplierId ? "Đã chọn" : "Đang đánh giá";
    }
  });
}

function getSupplierOptions(selectedId = "") {
  return state.suppliers.map((supplier) => (
    `<option value="${escapeXml(supplier.id)}" ${supplier.id === selectedId ? "selected" : ""}>${escapeXml(supplier.name)}</option>`
  )).join("");
}

function tenderQuoteTemplate(quote = {}, selectedSupplierId = "") {
  const quoteSupplierId = quote.supplierId || "";
  const isSelected = quoteSupplierId && quoteSupplierId === selectedSupplierId;
  return `
    <tr class="tender-quote-row">
      <td><input name="selectedQuote" type="radio" ${isSelected ? "checked" : ""} /></td>
      <td><div class="tender-supplier-control">
        <div class="tender-supplier-value"><input class="tender-supplier-name" aria-label="Nhà cung cấp báo giá" readonly placeholder="Chọn nhà cung cấp" value="${escapeXml(findSupplier(quoteSupplierId || state.suppliers[0]?.id)?.name || '')}" /><button type="button" class="tender-supplier-add" aria-label="Thêm nhà cung cấp cho dòng báo giá" title="Thêm nhà cung cấp mới">+</button></div>
        <button class="mini-button tender-supplier-choose" type="button" aria-haspopup="dialog">⌕ Chọn nhà cung cấp</button>
        <select name="supplierId" hidden aria-label="Mã nhà cung cấp báo giá">${getSupplierOptions(quoteSupplierId)}</select>
      </div></td>
      <td><input name="price" required inputmode="numeric" placeholder="0" value="${formatNumber(quote.price)}" /></td>
      <td><input name="deliveryDays" required min="0" type="number" value="${escapeXml(quote.deliveryDays ?? "")}" /></td>
      <td><input name="paymentTerm" placeholder="VD: 30 ngày" value="${escapeXml(quote.paymentTerm || "")}" /></td>
      <td><input name="note" placeholder="Điều kiện, bảo hành..." value="${escapeXml(quote.note || "")}" /></td>
      <td><button class="icon-button remove-tender-quote" type="button" title="Xóa dòng">x</button></td>
    </tr>
  `;
}

let departmentTarget = 'requestDepartment';
function getRequestDepartments() {
  const names = new Map();
  for (const value of [...state.requests.map(request => request.department), ...state.payments.filter(isOtherPayment).map(payment => payment.department), document.getElementById('requestDepartment').value, document.getElementById('paymentDepartment').value]) {
    const name = String(value || '').trim().replace(/\s+/g, ' ');
    const key = normalizeSearchText(name);
    if (key && !names.has(key)) names.set(key, name);
  }
  return [...names.values()].sort((a, b) => a.localeCompare(b, 'vi'));
}
function renderDepartmentPicker() {
  const terms = normalizeSearchText(document.getElementById('departmentQuery').value).split(' ').filter(Boolean);
  const matches = getRequestDepartments().filter(name => terms.every(term => normalizeSearchText(name).includes(term)));
  document.getElementById('departmentResults').innerHTML = matches.map(name => '<tr><td>' + escapeXml(name) + '</td><td><button type="button" class="mini-button" data-pick-department="' + escapeXml(name) + '" aria-label="Chọn ' + escapeXml(name) + '">Chọn</button></td></tr>').join('') || '<tr><td colspan="2">Không tìm thấy phòng ban. Bạn có thể thêm phòng ban mới.</td></tr>';
  document.getElementById('departmentCount').textContent = matches.length + ' phòng ban';
}
function openDepartmentAdd(value = '') {
  document.getElementById('departmentAddForm').reset();
  document.getElementById('newDepartmentName').value = value;
  document.getElementById('newDepartmentName').setCustomValidity('');
  document.getElementById('departmentAdd').showModal();
  document.getElementById('newDepartmentName').focus();
}
document.getElementById('chooseDepartmentBtn').addEventListener('click', () => {
  departmentTarget = 'requestDepartment';
  document.getElementById('departmentQuery').value = '';
  renderDepartmentPicker();
  document.getElementById('departmentPicker').showModal();
  document.getElementById('departmentQuery').focus();
});
document.getElementById('departmentQuery').addEventListener('input', renderDepartmentPicker);
document.getElementById('closeDepartmentPicker').addEventListener('click', () => document.getElementById('departmentPicker').close());
document.getElementById('departmentResults').addEventListener('click', event => {
  const button = event.target.closest('[data-pick-department]');
  if (!button) return;
  document.getElementById(departmentTarget).value = button.dataset.pickDepartment;
  document.getElementById('departmentPicker').close();
});
document.getElementById('addDepartmentBtn').addEventListener('click', () => { departmentTarget = 'requestDepartment'; openDepartmentAdd(); });
document.getElementById('newDepartmentFromPicker').addEventListener('click', () => openDepartmentAdd(document.getElementById('departmentQuery').value));
document.getElementById('closeDepartmentAdd').addEventListener('click', () => document.getElementById('departmentAdd').close());
document.getElementById('newDepartmentName').addEventListener('input', event => event.target.setCustomValidity(''));
document.getElementById('departmentAddForm').addEventListener('submit', event => {
  event.preventDefault();
  const input = document.getElementById('newDepartmentName');
  const name = input.value.trim().replace(/\s+/g, ' ');
  if (!name) {
    input.setCustomValidity('Vui lòng nhập tên phòng ban.');
    input.reportValidity();
    return;
  }
  const existing = getRequestDepartments().find(value => normalizeSearchText(value) === normalizeSearchText(name));
  document.getElementById(departmentTarget).value = existing || name;
  document.getElementById('departmentAdd').close();
  document.getElementById('departmentPicker').close();
  document.getElementById(departmentTarget === 'requestDepartment' ? 'chooseDepartmentBtn' : 'paymentChooseDepartment').focus();
});
document.getElementById('requestModal').addEventListener('submit', event => {
  if (!document.getElementById('requestDepartment').value.trim()) {
    event.preventDefault();
    event.stopImmediatePropagation();
    document.getElementById('chooseDepartmentBtn').click();
  }
});

let tenderSupplierPickerRow = null;
let supplierPickerCallback = null;
function renderTenderSupplierPicker() {
  const terms = normalizeSearchText(document.getElementById('tenderSupplierQuery').value).split(' ').filter(Boolean);
  const matches = state.suppliers.filter(supplier => {
    const text = normalizeSearchText(supplier.name + ' ' + (supplier.taxCode || ''));
    return terms.every(term => text.includes(term));
  });
  document.getElementById('tenderSupplierResults').innerHTML = matches.map(supplier => '<tr><td>' + escapeXml(supplier.name) + '</td><td>' + escapeXml(supplier.taxCode || '—') + '</td><td><button type="button" class="mini-button" data-pick-supplier="' + escapeXml(supplier.id) + '" aria-label="Chọn ' + escapeXml(supplier.name) + '">Chọn</button></td></tr>').join('') || '<tr><td colspan="3">Không tìm thấy nhà cung cấp phù hợp.</td></tr>';
  document.getElementById('tenderSupplierCount').textContent = matches.length + ' nhà cung cấp';
}
function openTenderSupplierPicker(row) {
  supplierPickerCallback = null;
  tenderSupplierPickerRow = row;
  document.getElementById('tenderSupplierQuery').value = '';
  renderTenderSupplierPicker();
  document.getElementById('tenderSupplierPicker').showModal();
  document.getElementById('tenderSupplierQuery').focus();
}

function reindexTenderQuoteRadios() {
  document.querySelectorAll("#tenderQuotes tr").forEach((row, index) => {
    row.querySelector('[name="selectedQuote"]').value = String(index);
  });
}

function addTenderQuoteRow(quote = {}, selectedSupplierId = "") {
  document.getElementById("tenderQuotes").insertAdjacentHTML("beforeend", tenderQuoteTemplate(quote, selectedSupplierId));
  reindexTenderQuoteRadios();
}

function resetTenderQuotes() {
  const firstSupplier = state.suppliers[0]?.id || "";
  document.querySelector('#tenderModal [name="selectionReason"]').value = "";
  document.getElementById("tenderQuotes").innerHTML = "";
  addTenderQuoteRow({ supplierId: firstSupplier }, firstSupplier);
  addTenderQuoteRow();
}

function fillTenderQuotes(tender) {
  document.getElementById("tenderQuotes").innerHTML = "";
  tender.quotes.forEach((quote) => addTenderQuoteRow(quote, tender.selectedSupplierId));
  if (!tender.quotes.length) resetTenderQuotes();
  reindexTenderQuoteRadios();
}

function collectTenderQuotes() {
  return [...document.querySelectorAll("#tenderQuotes tr")].map((row) => ({
    supplierId: row.querySelector('[name="supplierId"]').value,
    price: parseNumber(row.querySelector('[name="price"]').value),
    deliveryDays: Number(row.querySelector('[name="deliveryDays"]').value),
    paymentTerm: row.querySelector('[name="paymentTerm"]').value.trim(),
    note: row.querySelector('[name="note"]').value.trim()
  })).filter((quote) => quote.supplierId);
}

function collectTenderDraft() {
  return {
    tenderDate: document.getElementById("tenderDate").value,
    requestId: document.getElementById("tenderRequestSelect").value,
    requestCode: document.getElementById("tenderRequestCode").value,
    department: document.getElementById("tenderRequestDepartment").value,
    items: collectEditableItems("tenderRequestItems"),
    quotes: collectTenderQuotes(),
    selectedIndex: Number(document.querySelector('#tenderQuotes [name="selectedQuote"]:checked')?.value || 0),
    selectionReason: document.querySelector('#tenderModal [name="selectionReason"]').value
  };
}

function restoreTenderDraft(draft, newSupplierId = "") {
  showOnlyModal("tenderModal");
  document.getElementById("tenderDate").value = draft.tenderDate || "";
  document.getElementById("tenderRequestSelect").value = draft.requestId || "";
  document.getElementById("tenderGoodsName").value = getRequestGoodsName(findRequest(draft.requestId));
  document.getElementById("tenderRequestCode").value = draft.requestCode || "";
  document.getElementById("tenderRequestDepartment").value = draft.department || "";
  fillEditableItems("tenderRequestItems", draft.items || []);
  updateEditableItemsTotal("tenderRequestItems", "tenderRequestTotal");

  const quotes = [...(draft.quotes || [])];
  const replaceRow = newSupplierId && Number.isInteger(tenderSupplierTargetIndex) && quotes[tenderSupplierTargetIndex];
  if (replaceRow) quotes[tenderSupplierTargetIndex] = { ...quotes[tenderSupplierTargetIndex], supplierId: newSupplierId };
  else if (newSupplierId) quotes.push({ supplierId: newSupplierId, price: 0, deliveryDays: 0, paymentTerm: "", note: "" });
  const selectedSupplierId = (!replaceRow && newSupplierId) || quotes[draft.selectedIndex]?.supplierId || quotes[0]?.supplierId || "";
  document.getElementById("tenderQuotes").innerHTML = "";
  quotes.forEach((quote) => addTenderQuoteRow(quote, selectedSupplierId));
  if (!quotes.length) addTenderQuoteRow();
  document.querySelector('#tenderModal [name="selectionReason"]').value = draft.selectionReason || "";
}

function openEditTender(tenderId) {
  const tender = findTender(tenderId);
  if (!tender) return;

  showOnlyModal("tenderModal");
  document.getElementById("tenderDate").value = toStorageDate(tender.tenderDate || "");
  fillTenderRequestOptions(tender.requestId);
  document.getElementById("tenderRequestSelect").value = tender.requestId;
  fillTenderRequestDetails();
  document.querySelector('#tenderModal [name="selectionReason"]').value = tender.selectionReason || "";
  fillTenderQuotes(tender);
}

function fillTenderRequestDetails() {
  const request = findRequest(document.getElementById("tenderRequestSelect").value);
  document.getElementById("tenderGoodsName").value = getRequestGoodsName(request);
  document.getElementById("tenderRequestCode").value = request?.code || "";
  document.getElementById("tenderRequestDepartment").value = request?.department || "";
  fillEditableItems("tenderRequestItems", request ? getRequestItems(request) : []);
  updateEditableItemsTotal("tenderRequestItems", "tenderRequestTotal");
}

function applyTenderSuggestionToOrder() {
  const tender = findTender(document.getElementById("orderTenderSelect").value);
  document.getElementById("orderGoodsName").value = getRequestGoodsName(findRequest(tender?.requestId));
  const hint = document.getElementById("orderTenderHint");

  if (!tender) {
    hint.textContent = "Chưa có kết quả đấu thầu được chọn.";
    fillEditableItems("orderItems", []);
    updateDocumentTotals("order");
    return;
  }

  const request = findRequest(tender.requestId);
  const supplier = findSupplier(tender.selectedSupplierId);
  const selectedQuote = getSelectedTenderQuote(tender);
  document.getElementById("orderSupplierSelect").value = tender.selectedSupplierId;
  fillEditableItems("orderItems", request ? getRequestItems(request) : []);
  updateDocumentTotals("order");
  hint.textContent = `Đã chọn theo kết quả đấu thầu: ${escapeXml(supplier?.name || "NCC")}${selectedQuote ? " - " + formatMoney(selectedQuote.price) : ""}.`;
}

function openEditOrder(orderId) {
  const order = findOrder(orderId);
  if (!order) return;

  showOnlyModal("orderModal");
  editingOrderId = orderId;
  document.getElementById("orderGoodsName").value = getRequestGoodsName(requestForOrder(order));
  document.getElementById("contractNoInput").value = order.contractNo || order.code || "";
  const tenderId = order.tenderId || findTenderByRequest(order.requestId)?.id || "";
  fillOrderTenderOptions(tenderId);
  const tenderSelect = document.getElementById("orderTenderSelect");
  tenderSelect.required = Boolean(tenderId);
  if (!tenderId) tenderSelect.innerHTML = '<option value="">Hợp đồng cũ chưa có kết quả đấu thầu</option>';
  document.querySelector("#orderModal .modal-header h3").textContent = "Sửa hợp đồng mua hàng";
  document.getElementById("orderSubmitBtn").textContent = "Cập nhật hợp đồng";
  document.getElementById("orderTenderSelect").value = tenderId;
  document.getElementById("orderSupplierSelect").value = order.supplierId || "";
  document.querySelector('#orderModal [name="orderDate"]').value = formatDateDisplay(order.orderDate);
  document.querySelector('#orderModal [name="expectedDate"]').value = formatDateDisplay(order.expectedDate);
  fillEditableItems("orderItems", getOrderItems(order));
  fillDocumentAmounts("order", order);
  document.getElementById("orderTenderHint").textContent = "Đang sửa hợp đồng mua hàng hiện có.";
}

function collectRequestItems() {
  return [...document.querySelectorAll("#requestItems tr")].map((row) => {
    const quantity = Number(row.querySelector('[name="quantity"]').value);
    const unit = row.querySelector('[name="unit"]').value.trim();
    const unitPrice = parseNumber(row.querySelector('[name="unitPrice"]').value);
    rememberUnit(unit);
    return {
      item: row.querySelector('[name="item"]').value.trim(),
      specification: row.querySelector('[name="specification"]').value.trim(),
      quantity,
      unit,
      unitPrice,
      estimatedPrice: quantity * unitPrice
    };
  }).filter((item) => item.item);
}

function updateRequestItemRowTotal(row) {
  const quantity = Number(row.querySelector('[name="quantity"]').value || 0);
  const unitPrice = parseNumber(row.querySelector('[name="unitPrice"]').value);
  row.querySelector('[name="lineAmount"]').value = formatMoney(quantity * unitPrice);
}

function updateRequestEstimatedTotal() {
  const total = [...document.querySelectorAll("#requestItems tr")]
    .reduce((sum, row) => {
      const quantity = Number(row.querySelector('[name="quantity"]').value || 0);
      const unitPrice = parseNumber(row.querySelector('[name="unitPrice"]').value);
      return sum + quantity * unitPrice;
    }, 0);
  document.getElementById("requestEstimatedTotal").textContent = formatMoney(total);
}

function handleFormattedPriceInput(event, afterFormat) {
  if (!event.target.matches('[name="unitPrice"], [name="price"]')) return false;
  formatNumberInput(event.target);
  if (afterFormat) afterFormat(event.target);
  return true;
}

document.getElementById("navList").addEventListener("click", (event) => {
  const button = event.target.closest("[data-view]");
  if (button) switchView(button.dataset.view);
});

document.getElementById("dashboardView").addEventListener("click", (event) => {
  const button = event.target.closest("[data-export]");
  if (button) exportData(button.dataset.export);
});

document.getElementById("quickRequestBtn").addEventListener("click", () => openModal("requestModal"));
document.getElementById("syncNowBtn").addEventListener("click", syncFromCloud);
document.getElementById("resetDataBtn").addEventListener("click", () => {
  state = structuredClone(initialData);
  saveData();
  render();
});

document.querySelectorAll("[data-open-modal]").forEach((button) => {
  button.addEventListener("click", () => openModal(button.dataset.openModal));
});
document.getElementById("addSupplierFromOrderBtn").addEventListener("click", openSupplierFromOrder);
document.getElementById("addSupplierFromTenderBtn").addEventListener("click", openSupplierFromTender);
document.getElementById("orderTenderSelect").addEventListener("change", applyTenderSuggestionToOrder);
document.getElementById("tenderRequestSelect").addEventListener("change", fillTenderRequestDetails);

document.querySelectorAll(".close-modal").forEach((button) => button.addEventListener("click", closeModal));
document.getElementById("modalBackdrop").addEventListener("click", (event) => {
  if (event.target.id === "modalBackdrop") closeModal();
});

document.getElementById("addRequestItemBtn").addEventListener("click", addRequestItemRow);
document.getElementById("requestItems").addEventListener("input", (event) => {
  handleFormattedPriceInput(event);
  if (event.target.matches('[name="quantity"], [name="unitPrice"]')) {
    updateRequestItemRowTotal(event.target.closest("tr"));
    updateRequestEstimatedTotal();
  }
});
document.getElementById("requestItems").addEventListener("click", (event) => {
  const button = event.target.closest(".remove-request-item");
  if (!button) return;

  const rows = document.querySelectorAll("#requestItems tr");
  if (rows.length > 1) button.closest("tr").remove();
  updateRequestEstimatedTotal();
});
document.getElementById("addTenderRequestItemBtn").addEventListener("click", () => {
  addEditableItemRow("tenderRequestItems");
  updateEditableItemsTotal("tenderRequestItems", "tenderRequestTotal");
});
document.getElementById("tenderRequestItems").addEventListener("input", (event) => {
  handleFormattedPriceInput(event);
  if (event.target.matches('[name="quantity"], [name="unitPrice"]')) {
    updateEditableItemRowTotal(event.target.closest("tr"));
    updateEditableItemsTotal("tenderRequestItems", "tenderRequestTotal");
  }
});
document.getElementById("tenderRequestItems").addEventListener("click", (event) => {
  const button = event.target.closest(".remove-editable-item");
  if (!button) return;
  const rows = document.querySelectorAll("#tenderRequestItems tr");
  if (rows.length > 1) button.closest("tr").remove();
  updateEditableItemsTotal("tenderRequestItems", "tenderRequestTotal");
});
document.getElementById("addOrderItemBtn").addEventListener("click", () => {
  addEditableItemRow("orderItems");
  updateDocumentTotals("order");
});
document.getElementById("orderItems").addEventListener("input", (event) => {
  handleFormattedPriceInput(event);
  if (event.target.matches('[name="quantity"], [name="unitPrice"]')) {
    updateEditableItemRowTotal(event.target.closest("tr"));
    updateDocumentTotals("order");
  }
});
document.getElementById("orderItems").addEventListener("click", (event) => {
  const button = event.target.closest(".remove-editable-item");
  if (!button) return;
  const rows = document.querySelectorAll("#orderItems tr");
  if (rows.length > 1) button.closest("tr").remove();
  updateDocumentTotals("order");
});
document.getElementById("addTenderQuoteBtn").addEventListener("click", () => addTenderQuoteRow());
document.getElementById("tenderQuotes").addEventListener("input", (event) => {
  handleFormattedPriceInput(event);
});
document.getElementById('tenderSupplierQuery').addEventListener('input', renderTenderSupplierPicker);
document.getElementById('closeTenderSupplierPicker').addEventListener('click', () => document.getElementById('tenderSupplierPicker').close());
document.getElementById('tenderSupplierResults').addEventListener('click', event => {
  const button = event.target.closest('[data-pick-supplier]');
  if (!button || (!supplierPickerCallback && !tenderSupplierPickerRow?.isConnected)) return;
  const supplier = findSupplier(button.dataset.pickSupplier);
  if (!supplier) return;
  if (supplierPickerCallback) { supplierPickerCallback(supplier); document.getElementById('tenderSupplierPicker').close(); return; }
  tenderSupplierPickerRow.querySelector('[name="supplierId"]').value = supplier.id;
  tenderSupplierPickerRow.querySelector('.tender-supplier-name').value = supplier.name;
  document.getElementById('tenderSupplierPicker').close();
});
document.getElementById('tenderSupplierPicker').addEventListener('close', () => {
  tenderSupplierPickerRow?.querySelector('.tender-supplier-choose')?.focus();
  tenderSupplierPickerRow = null;
  supplierPickerCallback = null;
});
document.getElementById("tenderQuotes").addEventListener("click", (event) => {
  if (event.target.closest('.tender-supplier-choose')) {
    openTenderSupplierPicker(event.target.closest('tr'));
    return;
  }
  if (event.target.closest('.tender-supplier-add')) {
    const index = [...document.querySelectorAll('#tenderQuotes tr')].indexOf(event.target.closest('tr'));
    openSupplierFromTender();
    tenderSupplierTargetIndex = index;
    document.getElementById('supplierSubmitBtn').textContent = 'Lưu và chọn NCC';
    return;
  }

  const button = event.target.closest(".remove-tender-quote");
  if (!button) return;

  const rows = document.querySelectorAll("#tenderQuotes tr");
  if (rows.length > 1) button.closest("tr").remove();
  reindexTenderQuoteRadios();
});

document.querySelectorAll(".modal").forEach((form) => {
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form).entries());
    let nextModalId = null;
    let selectedSupplierId = null;
    let orderDraft = null;
    let tenderDraft = null;

    if (form.dataset.kind === "cloud") {
      saveCloudConfig({
        supabaseUrl: data.supabaseUrl,
        supabaseAnonKey: data.supabaseAnonKey
      });
      closeModal();
      syncFromCloud();
      return;
    }

    if (form.dataset.kind === "requests") {
      const items = collectRequestItems();
      const requestData = {
        code: data.code,
        requestDate: toStorageDate(data.requestDate),
        department: data.department,
        goodsName: (data.goodsName || "").trim(),
        items,
        reason: data.reason
      };

      if (editingRequestId) {
        const request = findRequest(editingRequestId);
        Object.assign(request, requestData);
      } else {
        state.requests.unshift({
          id: makeId("req"),
          ...requestData,
          status: "Chờ duyệt"
        });
      }
      switchView("requests");
    }

    if (form.dataset.kind === "orders") {
      const tender = findTender(data.tenderId);
      const items = collectEditableItems("orderItems");
      const orderData = {
        contractNo: data.contractNo.trim().slice(0, 20),
        tenderId: data.tenderId,
        requestId: tender?.requestId || findOrder(editingOrderId)?.requestId || "",
        supplierId: data.supplierId,
        orderDate: toStorageDate(data.orderDate),
        expectedDate: toStorageDate(data.expectedDate),
        ...calculateAmounts(items, parseNumber(data.discountAmount), parseNumber(data.vatAmount)),
        items
      };

      if (editingOrderId) {
        const order = findOrder(editingOrderId);
        Object.assign(order, orderData);
      } else {
        state.orders.unshift({
          id: makeId("po"),
          code: makeCode("PO", state.orders),
          ...orderData,
          status: "Đã gửi NCC"
        });
      }
      switchView("orders");
    }

    if (form.dataset.kind === "tenders") {
      const request = findRequest(data.requestId);
      if (request) {
        request.code = data.requestCode;
        request.department = data.department;
        request.items = collectEditableItems("tenderRequestItems");
      }
      const quotes = collectTenderQuotes();
      const selectedIndex = Number(document.querySelector('#tenderQuotes [name="selectedQuote"]:checked')?.value || 0);
      const selectedSupplierId = quotes[selectedIndex]?.supplierId || quotes[0]?.supplierId || "";
      const tenderData = {
        tenderDate: toStorageDate(data.tenderDate),
        requestId: data.requestId,
        selectedSupplierId,
        selectionReason: data.selectionReason,
        status: selectedSupplierId ? "Đã chọn" : "Đang đánh giá",
        quotes
      };
      const existingTender = state.tenders.find((tender) => tender.requestId === data.requestId);

      if (existingTender) {
        Object.assign(existingTender, tenderData);
      } else {
        state.tenders.unshift({
          id: makeId("td"),
          ...tenderData
        });
      }
      switchView("tenders");
    }

    if (form.dataset.kind === "suppliers") {
      const taxCode = normalizeTaxCode(data.taxCode);
      const duplicate = taxCode && state.suppliers.find((supplier) =>
        supplier.id !== editingSupplierId && normalizeTaxCode(supplier.taxCode) === taxCode);
      if (duplicate) {
        alert(`Mã số thuế này đã được sử dụng cho nhà cung cấp “${duplicate.name}”. Vui lòng kiểm tra lại.`);
        form.querySelector('[name="taxCode"]').focus();
        return;
      }
      const supplierData = {
        name: data.name,
        taxCode,
        category: data.category,
        contact: data.contact,
        phone: data.phone,
        email: data.email
      };

      if (editingSupplierId) {
        const supplier = findSupplier(editingSupplierId);
        Object.assign(supplier, supplierData);
        switchView("suppliers");
      } else if (supplierModalContext === "order") {
        const supplier = {
          id: makeId("sup"),
          ...supplierData
        };
        state.suppliers.unshift(supplier);
        orderDraft = Object.fromEntries(new FormData(document.getElementById("orderModal")).entries());
        orderDraft.items = collectEditableItems("orderItems");
        nextModalId = "orderModal";
        selectedSupplierId = supplier.id;
        supplierModalContext = null;
      } else if (supplierModalContext === "tender") {
        const supplier = {
          id: makeId("sup"),
          ...supplierData
        };
        state.suppliers.unshift(supplier);
        tenderDraft = collectTenderDraft();
        nextModalId = "tenderModal";
        selectedSupplierId = supplier.id;
        supplierModalContext = null;
      } else {
        state.suppliers.unshift({
          id: makeId("sup"),
          ...supplierData
        });
        switchView("suppliers");
      }
    }

    if (form.dataset.kind === "receipts") {
      const currentReceipt = state.receipts.find((receipt) => receipt.id === editingReceiptId);
      const keepingCurrentOrder = currentReceipt?.orderId === data.orderId;
      if (!findOrder(data.orderId) || (!keepingCurrentOrder && state.receipts.some((receipt) => receipt.orderId === data.orderId))) {
        alert("Vui lòng chọn hợp đồng chưa ghi nhận biên bản nghiệm thu.");
        return;
      }
      const items = collectEditableItems('receiptItems');
      const receiptData = {
        orderId: data.orderId,
        contractNo: findOrder(data.orderId)?.contractNo || findOrder(data.orderId)?.code || '',
        receivedDate: toStorageDate(data.receivedDate),
        acceptanceChair: data.acceptanceChair.trim(),
        items,
        receivedQty: items.reduce((sum, item) => sum + item.quantity, 0),
        ...calculateAmounts(items, parseNumber(data.discountAmount), parseNumber(data.vatAmount)),
        condition: data.condition,
        conclusion: data.conclusion.trim()
      };
      if (editingReceiptId) Object.assign(state.receipts.find(item => item.id === editingReceiptId), receiptData);
      else state.receipts.unshift({ id: makeId('gr'), ...receiptData });
      const order = findOrder(data.orderId);
      if (order && data.condition === "Đạt") order.status = "Đã nhận";
      switchView("receipts");
    }

    if (form.dataset.kind === "payments") {
      updatePaymentDueDate();
      if (!form.reportValidity()) return;
      const other = data.paymentType === 'other';
      if (!other && state.payments.some(p => p.orderId === data.orderId && p.id !== editingPaymentId)) {
        alert('Hợp đồng này đã có chứng từ thanh toán. Hãy chọn hợp đồng khác.'); return;
      }
      const existing = state.payments.find(p => p.id === editingPaymentId);
      const receipt = other ? null : selectedPaymentReceipt();
      if (!other && (!validReceiptAmount(receipt) || receipt.orderId !== data.orderId)) {
        alert('Cần có biên bản nghiệm thu với tổng tiền hợp lệ trước khi lưu chứng từ thanh toán.'); return;
      }
      let payee = other ? findSupplier(data.supplierId) || (pendingPaymentPayee?.id === data.supplierId ? pendingPaymentPayee : null) : null;
      const amount = other ? Number(String(data.amount).replace(/\./g, '').replace(/,/g, '.')) : Number(receipt.totalAmount);
      if (other && (!payee || !data.department.trim() || !Number.isFinite(amount) || amount <= 0)) {
        alert('Hãy chọn người nhận tiền, phòng ban và nhập số tiền lớn hơn 0.'); return;
      }
      if (other && pendingPaymentPayee?.id === payee.id) {
        const duplicate = payee.taxCode && state.suppliers.find(s => normalizeTaxCode(s.taxCode) === normalizeTaxCode(payee.taxCode));
        if (duplicate) payee = duplicate;
        else state.suppliers.push(payee);
      }
      const paymentDate = toStorageDate(data.paymentDate);
      const payment = {
        id: editingPaymentId || makeId('pay'), paymentType: other ? 'other' : 'contract',
        orderId: other ? '' : data.orderId, receiptId: receipt?.id || '',
        supplierId: other ? payee.id : '', payeeName: other ? payee.name : '', payeeTaxCode: other ? payee.taxCode || '' : '',
        department: other ? data.department.trim() : '',
        invoiceNo: data.invoiceNo.trim(), invoiceDate: toStorageDate(data.invoiceDate),
        documentReceivedDate: toStorageDate(data.documentReceivedDate), documentDate: toStorageDate(data.documentDate),
        description: data.description.trim().slice(0,200), paymentDate,
        dueDate: other ? toStorageDate(data.dueDate) : paymentDueDate(data.documentReceivedDate), amount,
        paidAmount: paymentDate ? amount : existing?.paymentDate ? 0 : Number(existing?.paidAmount || 0)
      };
      payment.status = updatePaymentStatus(payment);
      if (existing) Object.assign(existing, payment); else state.payments.unshift(payment);
      pendingPaymentPayee = null;
      switchView('payments');
    }

    saveData();
    render();

    if (nextModalId) {
      if (tenderDraft) {
        restoreTenderDraft(tenderDraft, selectedSupplierId);
      } else {
        showOnlyModal(nextModalId);
      }
      if (orderDraft) {
        fillOrderTenderOptions(orderDraft.tenderId);
        document.getElementById("orderTenderSelect").value = orderDraft.tenderId || "";
        document.getElementById("orderGoodsName").value = getRequestGoodsName(findRequest(findTender(orderDraft.tenderId)?.requestId));
        document.querySelector('#orderModal [name="orderDate"]').value = formatDateDisplay(orderDraft.orderDate);
        document.querySelector('#orderModal [name="expectedDate"]').value = formatDateDisplay(orderDraft.expectedDate);
        fillEditableItems("orderItems", orderDraft.items || []);
        updateDocumentTotals("order");
      }
      if (nextModalId === "orderModal") {
        document.getElementById("orderSupplierSelect").value = selectedSupplierId;
      }
      document.getElementById("supplierModal").reset();
    } else {
      closeModal();
    }
  });
});

document.body.addEventListener("click", (event) => {
  const button = event.target.closest("[data-action]");
  if (!button) return;

  const { action, id } = button.dataset;

  if (action === "edit-receipt") { openEditReceipt(id); return; }

  if (action === "edit-request") {
    openEditRequest(id);
    return;
  }

  if (action === "delete-request") {
    const request = findRequest(id);
    if (!request) return;
    const isConfirmed = window.confirm(`Bạn có chắc muốn xóa giấy xin mua ${escapeXml(request.code)}?`);
    if (!isConfirmed) return;
    const linkedOrderIds = state.orders.filter((order) => order.requestId === id).map((order) => order.id);
    state.requests = state.requests.filter((item) => item.id !== id);
    state.orders = state.orders.filter((order) => order.requestId !== id);
    state.tenders = state.tenders.filter((tender) => tender.requestId !== id);
    state.receipts = state.receipts.filter((receipt) => !linkedOrderIds.includes(receipt.orderId));
    state.payments = state.payments.filter((payment) => !linkedOrderIds.includes(payment.orderId));
  }

  if (action === "edit-order") {
    openEditOrder(id);
    return;
  }

  if (action === "edit-supplier") {
    openEditSupplier(id);
    return;
  }

  if (action === "delete-supplier") {
    deleteSupplier(id);
  }

  if (action === "edit-tender") {
    openEditTender(id);
    return;
  }

  if (action === "delete-tender") {
    const tender = findTender(id);
    if (!tender) return;
    const request = findRequest(tender.requestId);
    const isConfirmed = window.confirm(`Bạn có chắc muốn xóa kết quả đấu thầu của ${request?.code || "giấy xin mua này"}?`);
    if (!isConfirmed) return;
    state.tenders = state.tenders.filter((item) => item.id !== id);
  }

  if (action === "approve-request" || action === "reject-request") {
    const request = findRequest(id);
    request.status = action === "approve-request" ? "Đã duyệt" : "Từ chối";
  }

  if (action === "send-order" || action === "receive-order") {
    const order = findOrder(id);
    order.status = action === "send-order" ? "Đã gửi NCC" : "Đã nhận";
  }

  if (action === "edit-payment") {
    openEditPayment(id);
    return;
  }

  if (action === "delete-payment") {
    const payment = state.payments.find((item) => item.id === id);
    if (!payment || !confirm(`Xóa chứng từ thanh toán ${escapeXml(payment.invoiceNo)}?`)) return;
    state.payments = state.payments.filter(item => item.id !== id);
  }

  saveData();
  render();
});

onlineStart();

// Keep a synchronized scrollbar above every wide main list and report.
(() => {
  const main = document.querySelector('main');
  const controls = new Map();
  const printStyle = document.createElement('style');
  printStyle.textContent = '@media print { .table-top-scroll, .table-pinned-header { display:none !important; } }';
  document.head.append(printStyle);
  let headerFrame = 0;
  function updateHeaders() {
    headerFrame = 0;
    for (const [wrap, control] of controls) {
      const {table, header, pinned, copy} = control;
      const bounds = wrap.getBoundingClientRect();
      const original = header.getBoundingClientRect();
      const edge = Math.max(0, bounds.top);
      const show = bounds.width > 0 && original.top < edge && bounds.bottom > edge;
      pinned.hidden = !show;
      if (!show) continue;
      pinned.style.left = (bounds.left + wrap.clientLeft) + 'px';
      pinned.style.top = Math.min(edge, bounds.bottom - original.height) + 'px';
      pinned.style.width = wrap.clientWidth + 'px';
      pinned.style.height = original.height + 'px';
      copy.style.width = table.getBoundingClientRect().width + 'px';
      copy.style.transform = 'translateX(' + (-wrap.scrollLeft) + 'px)';
      const cells = header.querySelectorAll('th,td');
      copy.querySelectorAll('th,td').forEach((cell, i) => {
        cell.style.width = cells[i].getBoundingClientRect().width + 'px';
        cell.style.height = cells[i].getBoundingClientRect().height + 'px';
      });
    }
  }
  function scheduleHeaders() {
    if (!headerFrame) headerFrame = requestAnimationFrame(updateHeaders);
  }
  document.addEventListener('scroll', scheduleHeaders, true);
  window.addEventListener('resize', scheduleHeaders);
  function refresh() {
    for (const [wrap, control] of controls) {
      if (!wrap.isConnected) {
        control.resize.disconnect();
        control.top.remove();
        control.pinned.remove();
        controls.delete(wrap);
      }
    }
    main.querySelectorAll('.view > .table-wrap, .report-table-wrap, .inquiry-results').forEach(wrap => {
      if (controls.has(wrap)) return;
      const table = wrap.querySelector('table');
      const header = table?.querySelector('thead');
      if (!header) return;
      const pinned = document.createElement('div');
      pinned.className = 'table-pinned-header';
      pinned.hidden = true;
      pinned.setAttribute('aria-hidden', 'true');
      pinned.style.cssText = 'position:fixed;overflow:hidden;z-index:20;background:#f7f9f5;pointer-events:none;box-shadow:0 2px 3px #0002;';
      const copy = document.createElement('table');
      copy.className = table.className;
      copy.style.cssText = 'table-layout:fixed;min-width:0!important;margin:0;';
      copy.append(header.cloneNode(true));
      copy.querySelectorAll('[id]').forEach(element => element.removeAttribute('id'));
      pinned.append(copy);
      wrap.before(pinned);
      const top = document.createElement('div');
      top.className = 'table-top-scroll';
      top.tabIndex = 0;
      top.setAttribute('role', 'region');
      top.setAttribute('aria-label', 'Cuộn ngang ' + (wrap.closest('.view').querySelector('h3,h2')?.textContent || 'bảng dữ liệu'));
      top.style.cssText = 'overflow-x:auto;overflow-y:hidden;height:20px;margin:8px 0;';
      const track = document.createElement('div');
      track.style.height = '1px';
      top.append(track);
      wrap.before(top);
      top.addEventListener('scroll', () => {
        if (wrap.scrollLeft !== top.scrollLeft) wrap.scrollLeft = top.scrollLeft;
      });
      wrap.addEventListener('scroll', () => {
        if (top.scrollLeft !== wrap.scrollLeft) top.scrollLeft = wrap.scrollLeft;
      });
      const resize = new ResizeObserver(() => {
        track.style.width = wrap.scrollWidth + 'px';
        top.hidden = wrap.clientWidth === 0 || wrap.scrollWidth <= wrap.clientWidth + 1;
        top.scrollLeft = wrap.scrollLeft;
        scheduleHeaders();
      });
      controls.set(wrap, {top, resize, table, header, pinned, copy});
      resize.observe(table);
      resize.observe(wrap);
    });
    scheduleHeaders();
  }
  refresh();
  // Reports and query results replace their tables when filters change.
  new MutationObserver(refresh).observe(main, {childList:true, subtree:true});
})();

document.querySelectorAll('.modal-header button').forEach(button => {
  if (button.textContent.trim() === '×') button.textContent = '× Đóng';
});

document.getElementById('receiptOrderSelect').addEventListener('change', fillReceiptFromOrder);
document.getElementById('receiptViewOrder').addEventListener('click', () => {
  const preview = document.getElementById('receiptOrderPreview');
  preview.hidden = !preview.hidden;
  const button = document.getElementById('receiptViewOrder');
  button.setAttribute('aria-expanded', String(!preview.hidden));
  button.textContent = preview.hidden ? 'Mở Hợp đồng mua hàng' : 'Đóng Hợp đồng mua hàng';
});
document.getElementById('addReceiptItemBtn').addEventListener('click', () => { addEditableItemRow('receiptItems'); updateDocumentTotals('receipt'); });
document.getElementById('receiptItems').addEventListener('input', event => {
  handleFormattedPriceInput(event);
  updateEditableItemRowTotal(event.target.closest('tr'));
  updateDocumentTotals('receipt');
});
document.getElementById('receiptItems').addEventListener('click', event => {
  const button = event.target.closest('.remove-editable-item');
  if (button && document.querySelectorAll('#receiptItems tr').length > 1) { button.closest('tr').remove(); updateDocumentTotals('receipt'); }
});
for (const prefix of ['order', 'receipt']) {
  const form = document.getElementById(prefix + 'Modal');
  for (const field of ['discountAmount', 'vatAmount']) {
    form.elements[field].addEventListener('input', event => {
      const value = parseNumber(event.target.value);
      event.target.value = value ? (field === 'discountAmount' ? '-' : '') + formatNumber(value) : '';
      updateDocumentTotals(prefix);
    });
  }
}

// Read form values without saving or changing the document being edited.
function buildDocumentPrint(kind) {
  const form=document.getElementById(kind+'Modal');
  const value=name=>form.elements[name]?.value||'';
  const text=id=>document.getElementById(id)?.value||'';
  const esc=v=>escapeXml(String(v??''));
  const money=v=>Number(v||0).toLocaleString('vi-VN');
  const field=(label,v)=>`<div class="field"><b>${esc(label)}:</b> <span>${esc(v||'—')}</span></div>`;
  const table=(headers,rows)=>`<table><thead><tr>${headers.map(h=>`<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(c=>`<td>${esc(c)}</td>`).join('')}</tr>`).join('')||`<tr><td colspan="${headers.length}">Chưa có dữ liệu</td></tr>`}</tbody></table>`;
  let body='',title='',signatures=[],landscape=false;
  function items(id,adjust=false) {
    let subtotal=0;
    const rows=[...document.querySelectorAll('#'+id+' tr')].map((row,i)=>{
      const get=n=>row.querySelector('[name="'+n+'"]')?.value||'';
      const quantity=Number(get('quantity')),price=parseNumber(get('unitPrice')),amount=quantity*price;subtotal+=amount;
      return [i+1,get('item'),get('specification'),money(quantity),get('unit'),money(price),money(amount)];
    });
    let html=table(['STT','Mặt hàng','Quy cách','Số lượng','ĐVT','Đơn giá','Thành tiền'],rows);
    html+='<div class="totals">'+field(adjust?'Tổng tiền hàng chưa thuế':'Tổng ước tính',money(subtotal)+' VND');
    if(adjust){const discount=-Math.abs(parseNumber(value('discountAmount'))),vat=parseNumber(value('vatAmount'));html+=field('Tiền chiết khấu',money(discount)+' VND')+field('Tiền thuế VAT',money(vat)+' VND')+field('Tổng tiền hàng',money(subtotal+discount+vat)+' VND')}
    return html+'</div>';
  }
  function supplier(s) { return field('Nhà cung cấp',s?.name)+field('Mã số thuế',s?.taxCode)+field('Người liên hệ',s?.contact)+field('Điện thoại',s?.phone); }
  if(kind==='request') {
    title='GIẤY XIN MUA HÀNG';
    body=field('Số giấy',value('code'))+field('Ngày giấy',formatDateDisplay(value('requestDate')))+field('Phòng ban',value('department'))+field('Tên chung hàng hóa',value('goodsName'))+items('requestItems')+field('Lý do đề nghị',value('reason'));
    signatures=['Người đề nghị','Trưởng phòng ban','Người phê duyệt'];
  } else if(kind==='tender') {
    title='KẾT QUẢ ĐẤU THẦU';landscape=true;
    body=field('Ngày đấu thầu',formatDateDisplay(value('tenderDate')))+field('Số giấy xin mua',value('requestCode'))+field('Phòng ban',value('department'))+field('Tên chung hàng hóa',text('tenderGoodsName'))+'<h3>Danh mục mua hàng</h3>'+items('tenderRequestItems');
    const rows=[...document.querySelectorAll('#tenderQuotes tr')].map((row,i)=>{
      const get=n=>row.querySelector('[name="'+n+'"]')?.value||'';const s=findSupplier(get('supplierId'));
      return [i+1,s?.name||'—',s?.taxCode||'—',money(parseNumber(get('price'))),get('deliveryDays'),get('paymentTerm'),get('note'),row.querySelector('[name="selectedQuote"]')?.checked?'Được chọn':''];
    });
    body+='<h3>Bảng báo giá nhà cung cấp</h3>'+table(['STT','Nhà cung cấp','Mã số thuế','Giá báo (VND)','Thời gian giao (ngày)','Thanh toán','Ghi chú','Kết quả'],rows)+field('Lý do chọn',value('selectionReason'));
    signatures=['Người lập','Đại diện xét thầu','Người phê duyệt'];
  } else if(kind==='order') {
    title='HỢP ĐỒNG MUA HÀNG';const tender=findTender(value('tenderId')),request=findRequest(tender?.requestId);
    body=field('Số hợp đồng',value('contractNo'))+field('Ngày hợp đồng',formatDateDisplay(value('orderDate')))+field('Giấy xin mua',request?.code)+field('Ngày đấu thầu',formatDateDisplay(tender?.tenderDate))+field('Phòng ban',request?.department)+supplier(findSupplier(value('supplierId')))+field('Ngày giao dự kiến',formatDateDisplay(value('expectedDate')))+field('Tên chung hàng hóa',text('orderGoodsName'))+items('orderItems',true);
    signatures=['Người lập','Đại diện bên mua','Đại diện nhà cung cấp'];
  } else if(kind==='receipt') {
    title='BIÊN BẢN NGHIỆM THU HÀNG';const order=findOrder(value('orderId'));
    body=field('Số hợp đồng',order?.contractNo||order?.code)+supplier(findSupplier(order?.supplierId))+field('Ngày nhận',formatDateDisplay(value('receivedDate')))+field('Chủ nhiệm nghiệm thu',value('acceptanceChair'))+field('Tên chung hàng hóa',text('receiptGoodsName'))+'<h3>Danh mục thực nhận</h3>'+items('receiptItems',true)+field('Kết quả nghiệm thu',value('condition'))+field('Kết luận của hội đồng nghiệm thu',value('conclusion'));
    signatures=['Chủ nhiệm nghiệm thu','Đại diện giao hàng','Đại diện nhận hàng'];
  } else if(kind==='payment') {
    title='CHỨNG TỪ THANH TOÁN';const other=value('paymentType')==='other',order=other?null:findOrder(value('orderId'));
    body=field('Loại chứng từ',other?'Thanh toán khác':'Theo hợp đồng mua hàng')+field('Ngày nhận chứng từ',formatDateDisplay(value('documentReceivedDate')))+field('Ngày lập chứng từ',formatDateDisplay(value('documentDate')))+field('Đơn vị/người nhận tiền',text(other?'paymentPayeeName':'paymentSupplierName'))+field('Mã số thuế',text(other?'paymentPayeeTax':'paymentSupplierTaxCode'))+field('Phòng ban',other?value('department'):order?reportOrderDepartment(order):'')+field('Số tiền thanh toán',other?money(parseNumber(value('amount')))+' VND':text('paymentReceiptAmount'));
    if(!other)body+=field('Hợp đồng mua hàng',order?.contractNo||order?.code)+field('Kết quả nghiệm thu',text('paymentReceiptCondition'))+field('Kết luận nghiệm thu',text('paymentReceiptConclusion'));
    body+=field('Số hóa đơn',value('invoiceNo'))+field('Ngày hóa đơn',formatDateDisplay(value('invoiceDate')))+field('Nội dung thanh toán',value('description'))+field('Hạn thanh toán',formatDateDisplay(value('dueDate')))+field('Ngày thanh toán',formatDateDisplay(value('paymentDate')));
    const saved=state.payments.find(p=>p.id===editingPaymentId);
    body+=field('Trạng thái',value('paymentDate')?'Đã thanh toán':saved?.paidAmount?'Đã ghi nhận '+money(saved.paidAmount)+' VND; chưa có ngày thanh toán':'Chưa thanh toán');
    signatures=['Người lập','Người kiểm tra','Người phê duyệt'];
  }
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>${esc(title)}</title><style>
  @page{size:A4 ${landscape?'landscape':'portrait'};margin:14mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#111;font-size:10pt;line-height:1.45;margin:0;padding:18px}header{text-align:center;margin-bottom:20px}h1{font-size:18pt;margin:12px 0}h3{font-size:11pt;margin:16px 0 8px}.field{margin:6px 0;white-space:pre-wrap;overflow-wrap:anywhere}.field span{white-space:pre-wrap}table{width:100%;table-layout:fixed;border-collapse:collapse;margin:12px 0;font-size:9pt}th,td{border:1px solid #666;padding:6px;overflow-wrap:anywhere;white-space:pre-wrap;vertical-align:top}th{background:#eef2ee}th:first-child{width:6%}thead{display:table-header-group}tr{break-inside:avoid}.totals{text-align:right;break-inside:avoid}footer{display:flex;justify-content:space-around;gap:18px;text-align:center;margin-top:25px;padding-bottom:70px;break-inside:avoid}footer>div{flex:1}small{font-size:9pt}.stamp{font-size:8pt;color:#555;margin-top:15px}@media print{body{padding:0}}</style></head><body><header><div>TAMKTVD · QUẢN LÝ MUA HÀNG</div><h1>${esc(title)}</h1></header>${body}<footer>${signatures.map(s=>`<div><b>${esc(s)}</b><br><small>(Ký, ghi rõ họ tên)</small></div>`).join('')}</footer><div class="stamp">Ngày in: ${esc(formatDateDisplay(currentDateValue()))} · Đơn vị tiền: VND</div></body></html>`;
}

const documentPrintDialog=document.createElement('dialog');
documentPrintDialog.id='documentPrintDialog';
documentPrintDialog.innerHTML='<div class="document-print-toolbar"><strong>Xem trước chứng từ</strong><button type="button" id="documentPrintConfirm" class="primary-button" disabled>In / Lưu PDF</button><button type="button" id="documentPrintClose" class="ghost-button">Đóng</button></div><p>Bản in lấy nội dung hiện đang mở trong form, bao gồm chỉnh sửa chưa lưu. In không tự lưu chứng từ. Hợp đồng chỉ trình bày các thông tin đang có trong app.</p><iframe title="Bản in chứng từ" id="documentPrintFrame"></iframe>';
document.body.append(documentPrintDialog);
document.getElementById('documentPrintClose').addEventListener('click',()=>documentPrintDialog.close());
document.getElementById('documentPrintConfirm').addEventListener('click',()=>{const target=document.getElementById('documentPrintFrame').contentWindow;target.focus();target.print()});
function showDocumentPrint(html,note='Bản in lấy nội dung hiện đang mở trong form, bao gồm chỉnh sửa chưa lưu. In không tự lưu chứng từ. Hợp đồng chỉ trình bày các thông tin đang có trong app.') {
  const frame=document.getElementById('documentPrintFrame'),print=document.getElementById('documentPrintConfirm');
  documentPrintDialog.querySelector('p').textContent=note;
  print.disabled=true;frame.onload=()=>{print.disabled=false};frame.srcdoc=html;documentPrintDialog.showModal();
}
for(const kind of ['request','tender','order','receipt','payment']) {
  const button=document.createElement('button');button.type='button';button.className='ghost-button document-print-button';button.textContent='In chứng từ';
  document.querySelector('#'+kind+'Modal .modal-header').append(button);
  button.addEventListener('click',()=>{
    showDocumentPrint(buildDocumentPrint(kind));
  });
}
let inquirySelection = null;
let inquirySubmitted = '';

function inquiryMatches(query) {
  const q = normalizeSearchText(query);
  if (!q) return [];
  const rows = [
    ...state.requests.map(r => ({kind:'request', id:r.id, code:r.code || r.id, date:r.requestDate, detail:r.department || 'Chưa có phòng ban', aliases:[r.code]})),
    ...state.orders.map(o => ({kind:'order', id:o.id, code:o.contractNo || o.code || o.id, date:o.orderDate, detail:findSupplier(o.supplierId)?.name || 'Chưa có nhà cung cấp', aliases:[o.contractNo,o.code]}))
  ];
  return rows.filter(r => r.aliases.some(s => normalizeSearchText(s).includes(q)))
    .sort((a,b) => Number(b.aliases.some(s=>normalizeSearchText(s)===q))-Number(a.aliases.some(s=>normalizeSearchText(s)===q)) || a.code.localeCompare(b.code,'vi'));
}

function inquiryChain(selection) {
  const order = selection.kind === 'order' ? findOrder(selection.id) : null;
  const request = selection.kind === 'request' ? findRequest(selection.id) : findRequest(order?.requestId) || findRequest(findTender(order?.tenderId)?.requestId);
  const orders = selection.kind === 'order' ? (order ? [order] : []) : request ? state.orders.filter(o => o.requestId===request.id || findTender(o.tenderId)?.requestId===request.id) : [];
  const tenders = selection.kind === 'order' ? state.tenders.filter(t => t.id===order?.tenderId) : request ? state.tenders.filter(t => t.requestId===request.id || orders.some(o=>o.tenderId===t.id)) : [];
  return {request,tenders,orders};
}

function renderInquiry() {
  const e = escapeXml, date = value => validPaymentDate(value || '') ? formatDateDisplay(value) : 'Chưa ghi nhận ngày';
  const matches = inquiryMatches(inquirySubmitted);
  const status = document.getElementById('inquiryStatus'), output = document.getElementById('inquiryOutput');
  status.textContent = !inquirySubmitted ? 'Nhập số chứng từ để bắt đầu tra cứu.' : matches.length ? `${matches.length} kết quả. Chọn hồ sơ để xem quá trình.` : 'Không tìm thấy giấy xin mua hoặc hợp đồng phù hợp.';
  document.getElementById('inquiryMatches').innerHTML = matches.length ? `<div class="inquiry-results"><table><thead><tr><th>Loại hồ sơ</th><th>Số chứng từ</th><th>Ngày chứng từ</th><th>Phòng ban / Nhà cung cấp</th><th></th></tr></thead><tbody>${matches.map(r=>`<tr><td>${r.kind==='request'?'Giấy xin mua':'Hợp đồng'}</td><td>${e(r.code)}</td><td>${e(date(r.date))}</td><td>${e(r.detail)}</td><td><button type="button" class="mini-button" data-inquiry-kind="${r.kind}" data-inquiry-id="${e(r.id)}" aria-pressed="${inquirySelection?.kind===r.kind&&inquirySelection?.id===r.id}">Xem quá trình</button></td></tr>`).join('')}</tbody></table></div>` : '';
  if (!inquirySelection || !matches.some(r=>r.kind===inquirySelection.kind&&r.id===inquirySelection.id)) { inquirySelection=null; output.innerHTML=''; return; }
  const {request,tenders,orders} = inquiryChain(inquirySelection);
  const field = (label,value) => `<div><dt>${e(label)}</dt><dd>${e(value == null || value === '' ? '—' : value)}</dd></div>`;
  const open = (kind,id) => `<button type="button" class="mini-button" data-inquiry-open="${kind}" data-inquiry-id="${e(id)}">Mở chứng từ</button>`;
  const card = (title,fields,kind,id) => `<section class="inquiry-card"><div class="inquiry-card-heading"><h4>${e(title)}</h4>${kind?open(kind,id):''}</div><dl>${fields}</dl></section>`;
  const missing = message => `<p class="inquiry-missing">${e(message)}</p>`;
  const items = rows => (rows || []).map(i=>`${i.item || ''}: ${i.quantity ?? ''} ${i.unit || ''}`).join('; ');
  const req = request ? card('1. Giấy xin mua · '+(request.code||request.id),field('Ngày xin mua',date(request.requestDate))+field('Phòng ban',request.department)+field('Tên chung hàng hóa',getRequestGoodsName(request))+field('Trạng thái',request.status)+field('Danh mục đề nghị',items(getRequestItems(request)))+field('Giá trị đề nghị',formatMoney(getRequestTotal(request)))+field('Lý do',request.reason),'request',request.id) : missing('Chưa có giấy xin mua liên kết với hợp đồng này.');
  const tenderCards = tenders.map(t=>card('Kết quả đấu thầu',field('Ngày đấu thầu',date(t.tenderDate))+field('Nhà cung cấp được chọn',findSupplier(t.selectedSupplierId)?.name || 'Chưa chọn')+field('Số báo giá',(t.quotes||[]).length)+field('Lý do lựa chọn',t.selectionReason),'tender',t.id)).join('');
  const branches = orders.map(o=>{
    const receipts=state.receipts.filter(r=>r.orderId===o.id), payments=state.payments.filter(p=>!isOtherPayment(p)&&p.orderId===o.id);
    const contract=card('3. Hợp đồng · '+(o.contractNo||o.code||o.id),field('Ngày hợp đồng',date(o.orderDate))+field('Nhà cung cấp',findSupplier(o.supplierId)?.name)+field('Giá trị hợp đồng',formatMoney(getOrderTotal(o)))+field('Ngày giao dự kiến',date(o.expectedDate))+field('Trạng thái',o.status)+field('Danh mục mua',items(getOrderItems(o))),'order',o.id);
    const received=receipts.map(r=>card('Giao hàng / Nghiệm thu',field('Ngày nhận hàng / nghiệm thu',date(r.receivedDate))+field('Chủ nhiệm nghiệm thu',r.acceptanceChair)+field('Thực nhận',items(r.items))+field('Giá trị nghiệm thu',r.totalAmount == null ? 'Chưa ghi nhận' : formatMoney(r.totalAmount))+field('Kết quả',r.condition)+field('Kết luận',r.conclusion),'receipt',r.id)).join('');
    const paid=payments.map(p=>card('Chứng từ thanh toán · '+(p.invoiceNo||'Chưa có số hóa đơn'),field('Ngày nhận chứng từ',date(p.documentReceivedDate))+field('Ngày lập chứng từ',date(p.documentDate))+field('Ngày hóa đơn',date(p.invoiceDate))+field('Nội dung',p.description)+field('Số tiền',formatMoney(p.amount))+field('Hạn thanh toán',date(p.dueDate))+field('Ngày thanh toán',p.paymentDate?date(p.paymentDate):'Chưa ghi nhận ngày thanh toán')+field('Đã trả hiện tại',formatMoney(paymentPaidAmount(p)))+field('Còn phải trả',formatMoney(reportRemaining(p)))+field('Trạng thái',updatePaymentStatus(p)),'payment',p.id)).join('');
    return `<section class="inquiry-branch"><h3>${e(o.contractNo||o.code||o.id)}</h3>${contract}${!findTender(o.tenderId)?missing('Hợp đồng chưa liên kết trực tiếp với kết quả đấu thầu.'):''}<h4>4. Giao hàng và nghiệm thu</h4>${received||missing('Chưa ghi nhận biên bản nghiệm thu.')}<h4>5. Thanh toán</h4>${paid||missing('Chưa lập chứng từ thanh toán cho hợp đồng này.')}</section>`;
  }).join('');
  output.innerHTML=`<header><h3>Quá trình mua hàng · ${e(matches.find(r=>r.kind===inquirySelection.kind&&r.id===inquirySelection.id).code)}</h3><p>Ngày tháng lấy từ chứng từ đã lưu; ngày giao dự kiến không phải ngày giao thực tế. App hiện chưa lưu giờ thực hiện và ngày giao riêng ngoài ngày nhận/nghiệm thu.</p>${inquirySelection.kind==='order'?'<p>Đang xem riêng hợp đồng đã chọn và các chứng từ liên kết.</p>':'<p>Hiển thị tất cả hợp đồng liên kết với giấy xin mua này.</p>'}</header><div class="inquiry-timeline">${req}<h4>2. Đấu thầu</h4>${tenderCards||missing('Chưa có kết quả đấu thầu liên kết.')} ${branches||missing('Chưa lập hợp đồng; chưa có nghiệm thu và thanh toán theo hợp đồng.')}</div>`;
  const printButton=document.createElement('button');
  printButton.type='button';printButton.id='printInquiry';printButton.className='primary-button';printButton.textContent='In kết quả truy vấn';
  printButton.addEventListener('click',printInquiryResult);
  output.querySelector('header').prepend(printButton);
}

function printInquiryResult() {
  if(!inquirySelection)return;
  const output=document.getElementById('inquiryOutput');
  if(!output.querySelector('.inquiry-timeline'))return;
  // Snapshot exactly the selected, displayed result, including all contract branches.
  const copy=output.cloneNode(true);
  copy.querySelectorAll('button').forEach(button=>button.remove());
  const title=copy.querySelector('header h3').textContent;
  const html=`<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>${escapeXml(title)}</title><style>
  @page{size:A4 portrait;margin:14mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;font-size:10pt;line-height:1.4;color:#111;margin:0;padding:18px}h1{font-size:17pt;text-align:center;margin:10px 0 18px}.brand{text-align:center;font-size:10pt}h3{font-size:12pt}h4{font-size:10.5pt}h3,h4{break-after:avoid}p{margin:8px 0}header{border-bottom:1px solid #555;padding-bottom:10px;margin-bottom:14px}header p,.stamp{font-size:9pt;color:#444}.inquiry-card{border:1px solid #aaa;padding:10px;margin:10px 0;break-inside:auto}.inquiry-card-heading h4{margin:0 0 8px}.inquiry-card dl{margin:0;display:block}.inquiry-card dl>div{display:block;margin:5px 0;break-inside:avoid}dt{display:inline;font-weight:bold}dt:after{content:': '}dd{display:inline;margin:0;white-space:pre-wrap;overflow-wrap:anywhere}.inquiry-branch{margin-top:16px;border-top:2px solid #555;padding-top:8px}.inquiry-missing{border-left:3px solid #777;padding:8px;background:#f5f5f5;break-inside:avoid}footer{display:flex;gap:20px;justify-content:space-around;text-align:center;margin-top:24px;padding-bottom:65px;break-inside:avoid}footer>div{flex:1}small{font-size:9pt}@media print{body{padding:0}}
  </style></head><body><div class="brand">TAMKTVD · QUẢN LÝ MUA HÀNG</div><h1>KẾT QUẢ TRUY VẤN QUÁ TRÌNH MUA HÀNG</h1><p class="stamp">Ngày in: ${escapeXml(formatDateDisplay(currentDateValue()))} · Đơn vị tiền: VND</p>${copy.innerHTML}<footer><div><b>Người lập</b><br><small>(Ký, ghi rõ họ tên)</small></div><div><b>Người kiểm tra</b><br><small>(Ký, ghi rõ họ tên)</small></div></footer></body></html>`;
  showDocumentPrint(html,'Bản in gồm toàn bộ quá trình của hồ sơ đang xem, kể cả nội dung bên dưới màn hình. Ngày tháng và số tiền theo kết quả truy vấn tại lúc mở bản in.');
}

document.getElementById('inquirySearchForm').addEventListener('submit',event=>{
  event.preventDefault(); inquirySubmitted=document.getElementById('inquiryQuery').value.trim();
  const matches=inquiryMatches(inquirySubmitted); inquirySelection=matches.length===1?{kind:matches[0].kind,id:matches[0].id}:null; renderInquiry();
});
document.getElementById('inquiryClear').addEventListener('click',()=>{inquirySubmitted='';inquirySelection=null;document.getElementById('inquiryQuery').value='';renderInquiry();});
document.getElementById('inquiryMatches').addEventListener('click',event=>{const b=event.target.closest('[data-inquiry-kind]');if(b){inquirySelection={kind:b.dataset.inquiryKind,id:b.dataset.inquiryId};renderInquiry();}});
document.getElementById('inquiryOutput').addEventListener('click',event=>{const b=event.target.closest('[data-inquiry-open]');if(b){const actions={request:openEditRequest,tender:openEditTender,order:openEditOrder,receipt:openEditReceipt,payment:openEditPayment};actions[b.dataset.inquiryOpen]?.(b.dataset.inquiryId);}});

let reportPeriod = {from:'',to:'',missing:false,paymentDate:'documentReceivedDate'};
let currentReport = null;
function periodActive() { return !!(reportPeriod.from || reportPeriod.to || reportPeriod.missing); }
function dateInPeriod(value) {
  const date = toStorageDate(value || '');
  const valid = validPaymentDate(date);
  if (reportPeriod.missing) return !valid;
  if (!periodActive()) return true;
  return valid && (!reportPeriod.from || date >= reportPeriod.from) && (!reportPeriod.to || date <= reportPeriod.to);
}
function recordInPeriod(record, kind) {
  if (!record || kind === 'suppliers') return true;
  const fields = {requests:'requestDate',tenders:'tenderDate',orders:'orderDate',receipts:'receivedDate',payments:reportPeriod.paymentDate};
  return !fields[kind] || dateInPeriod(record[fields[kind]]);
}
function periodLabel() {
  return reportPeriod.missing ? 'Chứng từ chưa có ngày hợp lệ' : !periodActive() ? 'Toàn bộ thời gian' : `${reportPeriod.from ? formatDateDisplay(reportPeriod.from) : 'Từ đầu'} – ${reportPeriod.to ? formatDateDisplay(reportPeriod.to) : 'đến nay'}`;
}
function paymentDateLabel() { return {documentReceivedDate:'Ngày nhận chứng từ',documentDate:'Ngày lập chứng từ',invoiceDate:'Ngày hóa đơn',dueDate:'Hạn thanh toán',paymentDate:'Ngày thanh toán'}[reportPeriod.paymentDate]; }
function applyPeriod() {
  const from=document.getElementById('periodFrom').value,to=document.getElementById('periodTo').value;
  if(from && to && from>to) { document.getElementById('periodStatus').textContent='Từ ngày phải trước hoặc bằng Đến ngày.'; return false; }
  reportPeriod={from,to,missing:document.getElementById('periodMissing').value==='missing',paymentDate:document.getElementById('periodPaymentDate').value};
  document.getElementById('periodStatus').textContent=periodLabel()+' · Giấy xin mua: ngày giấy; đấu thầu: ngày đấu thầu; hợp đồng: ngày đặt; nghiệm thu: ngày nhận; thanh toán: '+paymentDateLabel()+'. Tổng quan: hợp đồng theo ngày đặt, thanh toán khác theo ngày lập. Danh mục nhà cung cấp giữ toàn bộ.';
  renderDashboard();applyMainSearches();renderReport();return true;
}
function refreshReportOptions() {
  const department=document.getElementById('reportDepartment'),supplier=document.getElementById('reportSupplier');
  const d=department.value,s=supplier.value;
  const names=[...new Set([...state.requests.map(r=>r.department),...state.payments.map(p=>p.department)].filter(Boolean))].sort((a,b)=>a.localeCompare(b,'vi'));
  department.innerHTML='<option value="">Tất cả</option>'+names.map(n=>`<option value="${escapeXml(n)}">${escapeXml(n)}</option>`).join('');
  supplier.innerHTML='<option value="">Tất cả</option>'+state.suppliers.map(p=>`<option value="${escapeXml(p.id)}">${escapeXml(p.name)}</option>`).join('');
  department.value=names.includes(d)?d:'';supplier.value=state.suppliers.some(p=>p.id===s)?s:'';
}
function reportSummary(title,basis,headers,money,rows) {
  const total=headers.map((_,i)=>money.includes(i)?rows.reduce((s,r)=>s+Number(r[i]||0),0):i===1?'Tổng cộng':'');
  return {title,basis,headers,money,rows,total};
}
function reportOrderDepartment(order) {
  return (findRequest(order.requestId)||findRequest(findTender(order.tenderId)?.requestId))?.department||'';
}
function reportRemaining(p) { return Math.max(0,Number(p.amount||0)-paymentPaidAmount(p)); }
function reportDue(p) {
  const due=toStorageDate(p.dueDate||''),today=currentDateValue();
  if(!validPaymentDate(due))return {label:'Chưa có hạn',days:''};
  const days=Math.max(0,Math.round((Date.parse(today+'T00:00:00Z')-Date.parse(due+'T00:00:00Z'))/86400000));
  return {label:days?'Quá hạn':due===today?'Đến hạn hôm nay':'Chưa đến hạn',days};
}
function buildAdditionalReport(kind,selected) {
  if(kind==='suppliers') {
    const groups=new Map();
    const group=(id,name)=>{const key=id||'name:'+name; if(!groups.has(key))groups.set(key,{name:name||'Chưa xác định',contract:0,other:0,paid:0,left:0});return groups.get(key)};
    for(const o of state.orders)if(dateInPeriod(o.orderDate)&&selected(reportOrderDepartment(o),o.supplierId))group(o.supplierId,findSupplier(o.supplierId)?.name).contract+=Number(getOrderTotal(o));
    for(const p of state.payments) {
      const supplier=paymentSupplier(p),id=supplier?.id||p.supplierId,name=supplier?.name||p.payeeName;
      if(!selected(paymentDepartment(p),id))continue;
      if(isOtherPayment(p)&&dateInPeriod(p.documentDate))group(id,name).other+=Number(p.amount||0);
      if(recordInPeriod(p,'payments')) {const r=group(id,name);r.paid+=paymentPaidAmount(p);r.left+=reportRemaining(p)}
    }
    const rows=[...groups.values()].sort((a,b)=>b.contract+b.other-a.contract-a.other).map((r,i)=>[i+1,r.name,r.contract,r.other,r.paid,r.left]);
    return reportSummary('Tổng hợp theo nhà cung cấp/người nhận tiền','Giá trị hợp đồng theo ngày hợp đồng; thanh toán khác theo ngày lập. Đã trả/còn phải trả theo chứng từ lọc bằng '+paymentDateLabel()+', tính tại hiện tại. Các cột dùng căn cứ ngày khác nhau; không lấy giá trị hợp đồng trừ đã trả để tính công nợ.', ['STT','Nhà cung cấp/người nhận','Giá trị hợp đồng','Thanh toán khác','Đã trả hiện tại','Còn phải trả hiện tại'],[2,3,4,5],rows);
  }
  if(kind==='progress') {
    const rows=[];
    for(const request of state.requests) {
      if(!dateInPeriod(request.requestDate))continue;
      const tenders=state.tenders.filter(t=>t.requestId===request.id);
      const orders=state.orders.filter(o=>o.requestId===request.id||tenders.some(t=>t.id===o.tenderId));
      if(!selected(request.department,supplierIdForRequest()))continue;
      function supplierIdForRequest(){return orders.find(o=>selected(request.department,o.supplierId))?.supplierId||tenders.find(t=>selected(request.department,t.selectedSupplierId))?.selectedSupplierId||''}
      const scopedOrders=orders.filter(o=>selected(request.department,o.supplierId));
      const scopedTenders=tenders.filter(t=>selected(request.department,t.selectedSupplierId));
      const receipts=state.receipts.filter(r=>scopedOrders.some(o=>o.id===r.orderId));
      const payments=state.payments.filter(p=>!isOtherPayment(p)&&scopedOrders.some(o=>o.id===p.orderId));
      const missing=[];
      if(!scopedTenders.length)missing.push('Chưa có kết quả đấu thầu');
      else if(scopedTenders.some(t=>!t.selectedSupplierId))missing.push('Chưa chọn nhà cung cấp');
      if(!scopedOrders.length)missing.push('Chưa có hợp đồng');
      for(const o of scopedOrders) {
        const code=o.contractNo||o.code||o.id;
        if(!receipts.some(r=>r.orderId===o.id))missing.push(code+': chưa nghiệm thu');
        else if(receipts.some(r=>r.orderId===o.id&&r.condition!=='Đạt'))missing.push(code+': cần xử lý kết quả nghiệm thu');
        if(!payments.some(p=>p.orderId===o.id))missing.push(code+': chưa lập chứng từ thanh toán');
      }
      if(payments.some(p=>reportRemaining(p)>0))missing.push('Còn tiền chưa thanh toán');
      rows.push([rows.length+1,request.code||request.id,formatDateDisplay(request.requestDate),request.department||'—',scopedTenders.map(t=>formatDateDisplay(t.tenderDate)||'Chưa có ngày').join('\n')||'Chưa có',scopedOrders.map(o=>o.contractNo||o.code||o.id).join('\n')||'Chưa có',receipts.map(r=>formatDateDisplay(r.receivedDate)+' · '+(r.condition||'Đã ghi nhận')).join('\n')||'Chưa có',payments.length+' chứng từ',missing.join('\n')||'Đã đủ hồ sơ và thanh toán']);
    }
    return reportSummary('Theo dõi tiến độ mua hàng','Lọc theo ngày giấy xin mua; hiển thị các bước liên kết đến hiện tại, kể cả phát sinh ngoài kỳ. Khi chọn nhà cung cấp chỉ xét hợp đồng/đấu thầu của nhà cung cấp đó. Kết quả nghiệm thu được hiển thị để đối chiếu.', ['STT','Giấy xin mua','Ngày giấy','Phòng ban','Ngày đấu thầu','Hợp đồng','Nghiệm thu / Kết quả','Thanh toán','Bước chưa hoàn thành'],[],rows);
  }
  if(kind==='paid') {
    const payments=state.payments.filter(p=>validPaymentDate(p.paymentDate)&&dateInPeriod(p.paymentDate)&&paymentPaidAmount(p)>0&&selected(paymentDepartment(p),paymentSupplier(p)?.id||p.supplierId)).sort((a,b)=>toStorageDate(a.paymentDate).localeCompare(toStorageDate(b.paymentDate)));
    const rows=payments.map((p,i)=>[i+1,formatDateDisplay(p.paymentDate),paymentSupplier(p)?.name||p.payeeName||'Chưa xác định',paymentDepartment(p)||'—',p.invoiceNo||'—',p.description||'',paymentPaidAmount(p)]);
    return reportSummary('Các khoản đã thanh toán trong kỳ','Luôn lọc theo Ngày thanh toán, không theo ô Ngày lọc thanh toán. Chứng từ đã trả nhưng chưa có ngày được loại khỏi báo cáo. App hiện lưu một ngày thanh toán cho mỗi chứng từ, chưa theo dõi riêng từng lần trả.', ['STT','Ngày thanh toán','Người nhận','Phòng ban','Số hóa đơn','Nội dung','Số tiền đã trả'],[6],rows);
  }
  if(kind==='unpaid') {
    const mode=document.getElementById('reportDueFilter').value;
    const payments=state.payments.filter(p=>recordInPeriod(p,'payments')&&reportRemaining(p)>0&&selected(paymentDepartment(p),paymentSupplier(p)?.id||p.supplierId)).filter(p=>mode==='all'||(mode==='overdue'?reportDue(p).label==='Quá hạn':mode==='today'?reportDue(p).label==='Đến hạn hôm nay':reportDue(p).label==='Chưa đến hạn')).sort((a,b)=>(toStorageDate(a.dueDate)||'9999').localeCompare(toStorageDate(b.dueDate)||'9999'));
    const rows=payments.map((p,i)=>[i+1,paymentSupplier(p)?.name||p.payeeName||'Chưa xác định',paymentDepartment(p)||'—',p.invoiceNo||'—',p.description||'',reportRemaining(p),formatDateDisplay(p.dueDate)||'—',reportDue(p).days,reportDue(p).label]);
    return reportSummary('Các khoản chưa thanh toán/đến hạn/quá hạn','Lọc theo '+paymentDateLabel()+'. Còn phải trả và số ngày quá hạn tính tại '+formatDateDisplay(currentDateValue())+', không phải số dư cuối kỳ. Nhóm: '+document.getElementById('reportDueFilter').selectedOptions[0].text+'.', ['STT','Người nhận','Phòng ban','Số hóa đơn','Nội dung','Còn phải trả','Hạn thanh toán','Số ngày quá hạn','Tình trạng hạn'],[5],rows);
  }
  return null;
}
function buildReport(kind, department='', supplierId='') {
  const selected=(dept,sup)=> (!department || dept===department) && (!supplierId || sup===supplierId);
  const additional=buildAdditionalReport(kind,selected);
  if(additional)return additional;
  if(kind==='departments') {
    const groups=new Map();
    const add=(dept,amount,other)=>{dept=dept||'Chưa xác định phòng ban';const r=groups.get(dept)||{name:dept,count:0,contracts:0,other:0};if(other)r.other+=amount;else{r.count++;r.contracts+=amount}groups.set(dept,r)};
    for(const order of state.orders) {
      const dept=(findRequest(order.requestId)||findRequest(findTender(order.tenderId)?.requestId))?.department||'';
      if(dateInPeriod(order.orderDate)&&selected(dept,order.supplierId))add(dept,Number(getOrderTotal(order)),false);
    }
    for(const p of state.payments)if(isOtherPayment(p)&&dateInPeriod(p.documentDate)&&selected(p.department||'',p.supplierId))add(p.department,Number(p.amount||0),true);
    const rows=[...groups.values()].sort((a,b)=>(b.contracts+b.other)-(a.contracts+a.other)).map((r,i)=>[i+1,r.name,r.count,r.contracts,r.other,r.contracts+r.other]);
    return {title:'Tổng hợp mua hàng theo phòng ban',basis:'Hợp đồng theo ngày đặt; thanh toán khác theo ngày lập chứng từ. Giá trị đã gồm chiết khấu và VAT; không cộng lại chứng từ thanh toán theo hợp đồng.',headers:['STT','Phòng ban','Số hợp đồng','Giá trị hợp đồng','Thanh toán khác','Tổng chi phí'],money:[3,4,5],rows,total:['','Tổng cộng',rows.reduce((s,r)=>s+r[2],0),... [3,4,5].map(c=>rows.reduce((s,r)=>s+r[c],0))]};
  }
  const unpaid=kind==='unpaid';
  const payments=state.payments.filter(p=>recordInPeriod(p,'payments')&&selected(paymentDepartment(p),paymentSupplier(p)?.id||p.supplierId)&&(!unpaid||Number(p.amount)-paymentPaidAmount(p)>0));
  payments.sort((a,b)=>(toStorageDate(a[reportPeriod.paymentDate]||'')).localeCompare(toStorageDate(b[reportPeriod.paymentDate]||''))||a.id.localeCompare(b.id));
  const rows=payments.map((p,i)=>[i+1,(paymentSupplier(p)?.name||p.payeeName||'Chưa xác định')+'\n'+(isOtherPayment(p)?'Thanh toán khác':'Theo hợp đồng'),paymentDepartment(p)||'—',(p.invoiceNo||'—')+'\n'+(formatDateDisplay(p.invoiceDate)||''),p.description||'','Nhận: '+formatDateDisplay(p.documentReceivedDate)+'\nLập: '+formatDateDisplay(p.documentDate),'Hạn: '+formatDateDisplay(p.dueDate)+'\nTrả: '+(formatDateDisplay(p.paymentDate)||'—'),Number(p.amount||0),paymentPaidAmount(p),Math.max(0,Number(p.amount)-paymentPaidAmount(p)),updatePaymentStatus(p)]);
  return {title:unpaid?'Các khoản chưa thanh toán':'Chi tiết chứng từ thanh toán',basis:'Lọc theo '+paymentDateLabel()+'. Số đã trả và còn lại là số hiện tại của các chứng từ được chọn, không phải số dư tại cuối kỳ. Khoản trả từng phần chỉ ghi trong nội dung chưa được tự tính.',headers:['STT','Người nhận / Loại','Phòng ban','Hóa đơn / Ngày','Nội dung','Ngày nhận / Lập CT','Hạn / Ngày trả','Số tiền','Đã trả hiện tại','Còn lại hiện tại','Trạng thái'],money:[7,8,9],rows,total:['','Tổng cộng','','','','','',...[7,8,9].map(c=>rows.reduce((s,r)=>s+r[c],0)),'']};
}
function renderReport() {
  const kind=document.getElementById('reportKind').value,department=document.getElementById('reportDepartment').value,supplierId=document.getElementById('reportSupplier').value;
  currentReport=buildReport(kind,department,supplierId);
  document.getElementById('reportDueControl').hidden=kind!=='unpaid';
  const widths={departments:[4,27,12,19,19,19],suppliers:[4,28,17,17,17,17],progress:[4,10,9,9,10,12,13,7,26],paid:[4,10,22,12,12,25,15],unpaid:[4,20,10,11,20,12,10,5,8]};
  const columnWidths=widths[kind];
  const r=currentReport,cell=(v,i)=>escapeXml(r.money.includes(i)?(Number(v)===0?'0':formatNumber(v)):v).replace(/\b\d{2}\/\d{2}\/\d{4}\b/g,date=>`<span class="report-date">${date}</span>`);
  document.getElementById('reportOutput').innerHTML=`<header><p>TAMKTVD · QUẢN LÝ MUA HÀNG</p><h2>${escapeXml(r.title)}</h2><p>${escapeXml(periodLabel())}</p><p>Phòng ban: ${escapeXml(department||'Tất cả')} · Người nhận: ${escapeXml(findSupplier(supplierId)?.name||'Tất cả')}</p><p class="report-basis">${escapeXml(r.basis)}</p><p>Đơn vị: VND · ${r.rows.length} dòng · Ngày lập báo cáo: ${escapeXml(formatDateDisplay(currentDateValue()))}</p></header><div class="report-table-wrap"><table class="${kind==='payments'?'payment-report':'summary-report'}">${columnWidths?`<colgroup>${columnWidths.map(w=>`<col style="width:${w}%">`).join('')}</colgroup>`:''}<thead><tr>${r.headers.map(h=>`<th>${escapeXml(h)}</th>`).join('')}</tr></thead><tbody>${r.rows.map(row=>`<tr>${row.map((v,i)=>`<td class="${r.money.includes(i)?'report-money':''}">${cell(v,i)}</td>`).join('')}</tr>`).join('')||`<tr><td colspan="${r.headers.length}">Không có dữ liệu phù hợp.</td></tr>`}<tr class="report-total">${r.total.map((v,i)=>`<td class="${r.money.includes(i)?'report-money':''}">${cell(v,i)}</td>`).join('')}</tr></tbody></table></div><footer class="report-signatures"><div>Người lập<br><small>(Ký, ghi rõ họ tên)</small></div><div>Người kiểm tra<br><small>(Ký, ghi rõ họ tên)</small></div><div>Người phê duyệt<br><small>(Ký, ghi rõ họ tên)</small></div></footer>`;
}
document.getElementById('periodFilter').addEventListener('submit',e=>{e.preventDefault();applyPeriod()});
document.getElementById('clearPeriod').addEventListener('click',()=>{document.getElementById('periodFilter').reset();applyPeriod()});
for(const id of ['periodFrom','periodTo'])document.getElementById(id).addEventListener('input',()=>document.getElementById('periodPreset').value='custom');
document.getElementById('periodPreset').addEventListener('change',e=>{
 const now=new Date(),y=now.getFullYear(),m=now.getMonth();let from='',to='';
 const iso=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
 if(e.target.value==='custom')return;
 if(e.target.value==='month'){from=iso(new Date(y,m,1));to=iso(new Date(y,m+1,0))}
 if(e.target.value==='previous'){from=iso(new Date(y,m-1,1));to=iso(new Date(y,m,0))}
 if(e.target.value==='quarter'){const q=Math.floor(m/3)*3;from=iso(new Date(y,q,1));to=iso(new Date(y,q+3,0))}
 if(e.target.value==='year'){from=iso(new Date(y,0,1));to=iso(new Date(y,11,31))}
 document.getElementById('periodFrom').value=from;document.getElementById('periodTo').value=to;
});
document.getElementById('viewReport').addEventListener('click',applyPeriod);
for(const id of ['reportKind','reportDepartment','reportSupplier','reportDueFilter'])document.getElementById(id).addEventListener('change',renderReport);
document.getElementById('printReport').addEventListener('click',()=>{if(applyPeriod())window.print()});
document.getElementById('exportReport').addEventListener('click',()=>{if(applyPeriod()){const r=currentReport;downloadExcelFile('bao-cao-'+document.getElementById('reportKind').value+'.xls',r.title+' · '+periodLabel(),r.headers,[...r.rows,r.total])}});


const STORAGE_KEY = "purchase-tracking-data-v1";
const CLOUD_CONFIG_KEY = "purchase-cloud-config-v1";
const CLOUD_TABLE = "purchase_app_data";
const CLOUD_ROW_ID = "company-main";
const DEFAULT_SUPABASE_URL = "";
const DEFAULT_SUPABASE_ANON_KEY = "";

const today = new Date();
const addDays = (days) => {
  const next = new Date(today);
  next.setDate(today.getDate() + days);
  return next.toISOString().slice(0, 10);
};

const initialData = {
  units: ["cái", "cuộn", "thùng", "cây", "hộp", "kg", "mét", "bộ"],
  suppliers: [
    { id: "sup-1", name: "Công ty An Phát", category: "Vật tư sản xuất", contact: "Nguyễn Minh", phone: "0901 222 333", email: "minh@anphat.vn" },
    { id: "sup-2", name: "Tin học Sao Bắc", category: "Thiết bị IT", contact: "Trần Linh", phone: "0914 555 888", email: "sales@saobac.vn" },
    { id: "sup-3", name: "Văn phòng Xanh", category: "Văn phòng phẩm", contact: "Lê Hà", phone: "0988 120 120", email: "contact@vpxanh.vn" }
  ],
  requests: [
    {
      id: "req-1",
      code: "YC-2606-001",
      requestDate: addDays(-8),
      department: "Sản xuất",
      items: [
        { item: "Giắc cắm công nghiệp", specification: "Loại 3 pha, 32A", quantity: 120, unit: "cái", unitPrice: 150000, estimatedPrice: 18000000 },
        { item: "Dây điện chịu nhiệt", specification: "2.5mm, lõi đồng", quantity: 40, unit: "cuộn", unitPrice: 300000, estimatedPrice: 12000000 }
      ],
      reason: "Bổ sung cho dây chuyền mới",
      status: "Chờ duyệt"
    },
    {
      id: "req-2",
      code: "YC-2606-002",
      requestDate: addDays(-7),
      department: "IT",
      items: [
        { item: "Laptop kế toán", specification: "Core i5, RAM 16GB, SSD 512GB", quantity: 3, unit: "cái", unitPrice: 24000000, estimatedPrice: 72000000 }
      ],
      reason: "Thay máy cũ chậm",
      status: "Đã duyệt"
    },
    {
      id: "req-3",
      code: "YC-2606-003",
      requestDate: addDays(-6),
      department: "Hành chính",
      items: [
        { item: "Giấy A4", specification: "Định lượng 70gsm", quantity: 80, unit: "thùng", unitPrice: 300000, estimatedPrice: 24000000 },
        { item: "Bút bi", specification: "Mực xanh, đầu 0.5mm", quantity: 200, unit: "cây", unitPrice: 15000, estimatedPrice: 3000000 }
      ],
      reason: "Dự trù quý 3",
      status: "Đã duyệt"
    }
  ],
  orders: [
    { id: "po-1", code: "PO-2606-001", requestId: "req-2", supplierId: "sup-2", orderDate: addDays(-6), expectedDate: addDays(3), totalAmount: 70500000, status: "Đang giao" },
    { id: "po-2", code: "PO-2606-002", requestId: "req-3", supplierId: "sup-3", orderDate: addDays(-10), expectedDate: addDays(-2), totalAmount: 23200000, status: "Đã nhận" }
  ],
  tenders: [
    {
      id: "td-1",
      requestId: "req-2",
      selectedSupplierId: "sup-2",
      selectionReason: "Giá phù hợp, có sẵn hàng và hỗ trợ bảo hành nhanh.",
      status: "Đã chọn",
      quotes: [
        { supplierId: "sup-2", price: 70500000, deliveryDays: 5, paymentTerm: "Thanh toán sau 30 ngày", note: "Bảo hành 12 tháng" },
        { supplierId: "sup-1", price: 74200000, deliveryDays: 8, paymentTerm: "Đặt cọc 30%", note: "Cần đặt cọc 30%" }
      ]
    }
  ],
  receipts: [
    { id: "gr-1", orderId: "po-2", receivedDate: addDays(-2), receivedQty: 80, condition: "Đạt", note: "Nhận đủ hàng, chứng từ hợp lệ." }
  ],
  payments: [
    { id: "pay-1", orderId: "po-2", invoiceNo: "HD-000918", dueDate: addDays(12), amount: 23200000, paidAmount: 0, status: "Chưa thanh toán" }
  ]
};

const viewTitles = {
  reports: "Báo cáo",
  inquiry: "Truy vấn dữ liệu",
  dashboard: "Tổng quan",
  requests: "Giấy xin mua hàng",
  tenders: "Kết quả đấu thầu",
  orders: "Hợp đồng mua hàng",
  suppliers: "Nhà cung cấp",
  receipts: "Nghiệm thu hàng",
  payments: "Chứng từ thanh toán"
};

const statusAliases = {
  "Cho duyet": "Chờ duyệt",
  "Da duyet": "Đã duyệt",
  "Tu choi": "Từ chối",
  "Dang giao": "Đang giao",
  "Da nhan": "Đã nhận",
  "Da gui NCC": "Đã gửi NCC",
  "Chua thanh toan": "Chưa thanh toán",
  "Thanh toan mot phan": "Thanh toán một phần",
  "Da thanh toan": "Đã thanh toán",
  "Qua han": "Quá hạn",
  "Dat": "Đạt",
  "Thieu hang": "Thiếu hàng",
  "Hu hong": "Hư hỏng",
  "Can kiem tra": "Cần kiểm tra"
};

const statusClass = {
  "Chờ duyệt": "pending",
  "Đã duyệt": "approved",
  "Từ chối": "rejected",
  "Đang giao": "progress",
  "Đã nhận": "done",
  "Đã gửi NCC": "progress",
  "Chưa thanh toán": "pending",
  "Thanh toán một phần": "partial",
  "Đã thanh toán": "paid",
  "Quá hạn": "late",
  "Đạt": "done",
  "Thiếu hàng": "pending",
  "Hư hỏng": "rejected",
  "Cần kiểm tra": "progress",
  "Đã chọn": "approved",
  "Đang đánh giá": "pending"
};

let state = loadData();
let editingRequestId = null;
let editingOrderId = null;
let editingReceiptId = null;
let editingSupplierId = null;
let editingPaymentId = null;
let supplierModalContext = null;
let cloudConfig = loadCloudConfig();
let cloudSaveTimer = null;
let cloudStatusText = "";

function loadData() {
  return onlineEmpty();

  const stored = localStorage.getItem(STORAGE_KEY);
  const data = stored ? JSON.parse(stored) : structuredClone(initialData);
  const units = [...new Set([...(data.units || initialData.units), ...collectUnitsFromData(data)])];
  return normalizeLoadedData({
    ...structuredClone(initialData),
    ...data,
    suppliers: data.suppliers || [],
    requests: data.requests || [],
    orders: data.orders || [],
    tenders: data.tenders || [],
    receipts: data.receipts || [],
    payments: data.payments || [],
    units
  });
}

function saveData(options = {}) {
  return onlineSave();

  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  if (!options.localOnly) queueCloudSave();
}

function loadCloudConfig() {
  return {};

  const stored = localStorage.getItem(CLOUD_CONFIG_KEY);
  const data = stored ? JSON.parse(stored) : {};
  return {
    supabaseUrl: data.supabaseUrl || DEFAULT_SUPABASE_URL,
    supabaseAnonKey: data.supabaseAnonKey || DEFAULT_SUPABASE_ANON_KEY
  };
}

function saveCloudConfig(config) {
  cloudConfig = {
    supabaseUrl: String(config.supabaseUrl || "").trim().replace(/\/$/, ""),
    supabaseAnonKey: String(config.supabaseAnonKey || "").trim()
  };
  localStorage.setItem(CLOUD_CONFIG_KEY, JSON.stringify(cloudConfig));
}

function isCloudConfigured() {
  return Boolean(cloudConfig.supabaseUrl && cloudConfig.supabaseAnonKey);
}

function setCloudStatus(text) {
  cloudStatusText = text;
  const status = document.getElementById("cloudStatus");
  if (status) status.textContent = text;
}

function renderCloudStatus() {
  setCloudStatus(cloudStatusText || (isCloudConfigured() ? "Đã bật đồng bộ" : "Dữ liệu máy này"));
}

function getSupabaseHeaders(extra = {}) {
  return {
    apikey: cloudConfig.supabaseAnonKey,
    Authorization: `Bearer ${cloudConfig.supabaseAnonKey}`,
    "Content-Type": "application/json",
    ...extra
  };
}

async function requestSupabase(path, options = {}) {
  if (!isCloudConfigured()) throw new Error("Chưa cấu hình đồng bộ online");
  const response = await fetch(`${cloudConfig.supabaseUrl}${path}`, {
    ...options,
    headers: getSupabaseHeaders(options.headers || {})
  });
  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || `Supabase lỗi ${response.status}`);
  }
  if (response.status === 204) return null;
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

async function loadDataFromCloud() {
  const rows = await requestSupabase(`/rest/v1/${CLOUD_TABLE}?id=eq.${encodeURIComponent(CLOUD_ROW_ID)}&select=data,updated_at&limit=1`);
  const remoteData = rows?.[0]?.data;
  if (!remoteData) return false;
  state = normalizeLoadedData({
    ...structuredClone(initialData),
    ...remoteData,
    suppliers: remoteData.suppliers || [],
    requests: remoteData.requests || [],
    orders: remoteData.orders || [],
    tenders: remoteData.tenders || [],
    receipts: remoteData.receipts || [],
    payments: remoteData.payments || [],
    units: remoteData.units || initialData.units
  });
  saveData({ localOnly: true });
  return true;
}

async function saveDataToCloudNow() {
  if (!isCloudConfigured()) {
    renderCloudStatus();
    return;
  }
  try {
    setCloudStatus("Đang lưu online...");
    await requestSupabase(`/rest/v1/${CLOUD_TABLE}?on_conflict=id`, {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({
        id: CLOUD_ROW_ID,
        data: state,
        updated_at: new Date().toISOString()
      })
    });
    setCloudStatus("Đã đồng bộ online");
  } catch (error) {
    console.error(error);
    setCloudStatus("Lỗi đồng bộ");
  }
}

function queueCloudSave() {
  if (!isCloudConfigured()) {
    renderCloudStatus();
    return;
  }
  window.clearTimeout(cloudSaveTimer);
  cloudSaveTimer = window.setTimeout(saveDataToCloudNow, 700);
}

async function syncFromCloud() {
  return onlineRefresh(true);

  if (!isCloudConfigured()) {
    setCloudStatus("Chưa cấu hình online");
    return;
  }
  try {
    setCloudStatus("Đang tải dữ liệu...");
    const hasRemoteData = await loadDataFromCloud();
    if (!hasRemoteData) {
      await saveDataToCloudNow();
      setCloudStatus("Đã tạo dữ liệu online");
    } else {
      setCloudStatus("Đã tải dữ liệu online");
    }
    render();
  } catch (error) {
    console.error(error);
    setCloudStatus("Lỗi đồng bộ");
  }
}

function formatMoney(value) {
  return Number(value || 0).toLocaleString("vi-VN") + " VND";
}

function parseNumber(value) {
  return Number(String(value || "").replace(/[^\d]/g, "")) || 0;
}

function formatNumber(value) {
  const number = parseNumber(value);
  return number ? number.toLocaleString("vi-VN") : "";
}

function formatNumberInput(input) {
  input.value = /^0+$/.test(input.value) ? '0' : formatNumber(input.value);
}

function formatDateDisplay(value) {
  if (!value) return "";
  const text = String(value);
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(text)) return text;
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : text;
}

function toStorageDate(value) {
  if (!value) return "";
  const text = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const match = text.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return match ? `${match[3]}-${match[2]}-${match[1]}` : text;
}

function dateTimestamp(value) {
  const timestamp = Date.parse(`${toStorageDate(value)}T00:00:00`);
  return Number.isNaN(timestamp) ? 0 : timestamp;
}

function sortByNewestRequestDate(requests) {
  return [...requests].sort((a, b) => dateTimestamp(b.requestDate) - dateTimestamp(a.requestDate));
}

function normalizeStatus(status) {
  return statusAliases[status] || status || "";
}

function normalizeLoadedData(data) {
  data.requests = (data.requests || []).map((request) => ({
    ...request,
    status: normalizeStatus(request.status),
    items: getNormalizedItems(request.items)
  }));
  data.orders = (data.orders || []).map((order) => ({
    ...order,
    status: normalizeStatus(order.status),
    items: getNormalizedItems(order.items)
  }));
  data.receipts = (data.receipts || []).map((receipt) => ({
    ...receipt,
    condition: normalizeStatus(receipt.condition)
  }));
  data.payments = (data.payments || []).map((payment) => ({
    ...payment,
    status: normalizeStatus(payment.status)
  }));
  return data;
}

function getNormalizedItems(items = []) {
  return Array.isArray(items) ? items.map((item) => ({
    ...item,
    specification: item.specification || item.spec || ""
  })) : [];
}

function escapeXml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function formatItemsForExport(items) {
  return items.map((item) => (
    `${item.item || ""}${item.specification ? " - " + item.specification : ""} - ${item.quantity || 0} ${item.unit || ""} - ${formatMoney(item.estimatedPrice || 0)}`
  )).join("\n");
}

function formatQuotesForExport(tender) {
  return (tender.quotes || []).map((quote) => {
    const supplier = findSupplier(quote.supplierId);
    return [
      supplier?.name || "Không rõ",
      formatMoney(quote.price || 0),
      `${quote.deliveryDays || 0} ngày giao`,
      quote.paymentTerm ? `Thanh toán: ${quote.paymentTerm}` : "",
      quote.note || ""
    ].filter(Boolean).join(" - ");
  }).join("\n");
}

function downloadExcelFile(fileName, sheetName, headers, rows) {
  const safeSheetName = sheetName.replace(/[\\/?*[\]:]/g, " ").slice(0, 31);
  const headerXml = headers.map((header) => (
    `<Cell><Data ss:Type="String">${escapeXml(header)}</Data></Cell>`
  )).join("");
  const rowXml = rows.map((row) => (
    `<Row>${row.map((cell) => {
      const isNumber = typeof cell === "number" && Number.isFinite(cell);
      return `<Cell><Data ss:Type="${isNumber ? "Number" : "String"}">${escapeXml(cell)}</Data></Cell>`;
    }).join("")}</Row>`
  )).join("");
  const workbook = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:o="urn:schemas-microsoft-com:office:office"
  xmlns:x="urn:schemas-microsoft-com:office:excel"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Worksheet ss:Name="${escapeXml(safeSheetName)}">
    <Table>
      <Row>${headerXml}</Row>
      ${rowXml}
    </Table>
  </Worksheet>
</Workbook>`;
  const blob = new Blob([workbook], { type: "application/vnd.ms-excel;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(link.href);
}

function exportRequestsToExcel() {
  downloadExcelFile("danh-muc-giay-xin-mua.xls", "Giấy xin mua", [
    "Số giấy xin mua",
    "Ngày giấy",
    "Phòng ban",
    "Tên chung hàng hóa",
    "Danh sách mặt hàng",
    "Tổng tiền",
    "Lý do",
    "Trạng thái"
  ], state.requests.filter(r => recordInPeriod(r, 'requests')).map((request) => [
    request.code,
    formatDateDisplay(request.requestDate),
    request.department,
    getRequestGoodsName(request),
    formatItemsForExport(getRequestItems(request)),
    getRequestTotal(request),
    request.reason || "",
    request.status || ""
  ]));
}

function exportTendersToExcel() {
  downloadExcelFile("danh-muc-ket-qua-dau-thau.xls", "Kết quả đấu thầu", [
    "Ngày đấu thầu",
    "Số giấy xin mua",
    "Phòng ban",
    "Danh sách mặt hàng",
    "Tổng tiền giấy xin mua",
    "NCC được chọn",
    "Giá chọn",
    "Thời gian giao",
    "Thời gian thanh toán",
    "Tất cả báo giá",
    "Lý do chọn",
    "Trạng thái"
  ], state.tenders.filter(r => recordInPeriod(r, 'tenders')).map((tender) => {
    const request = findRequest(tender.requestId);
    const selectedQuote = getSelectedTenderQuote(tender);
    const supplier = findSupplier(tender.selectedSupplierId);
    return [
      formatDateDisplay(tender.tenderDate),
      request?.code || "",
      request?.department || "",
      request ? formatItemsForExport(getRequestItems(request)) : "",
      request ? getRequestTotal(request) : 0,
      supplier?.name || "",
      selectedQuote?.price || 0,
      selectedQuote?.deliveryDays ? `${selectedQuote.deliveryDays} ngày` : "",
      selectedQuote?.paymentTerm || "",
      formatQuotesForExport(tender),
      tender.selectionReason || "",
      tender.status || ""
    ];
  }));
}

function exportOrdersToExcel() {
  downloadExcelFile("danh-muc-hop-dong-mua-hang.xls", "Hợp đồng mua hàng", [
    "Số hợp đồng",
    "Ngày đặt",
    "Ngày giao dự kiến",
    "Nhà cung cấp",
    "Số giấy xin mua",
    "Danh sách mặt hàng",
    "Tổng tiền hàng chưa thuế",
    "Tiền chiết khấu",
    "Tiền thuế VAT",
    "Tổng tiền hàng",
    "Trạng thái"
  ], state.orders.filter(r => recordInPeriod(r, 'orders')).map((order) => {
    const supplier = findSupplier(order.supplierId);
    const request = findRequest(order.requestId);
    return [
      order.contractNo || order.code,
      formatDateDisplay(order.orderDate),
      formatDateDisplay(order.expectedDate),
      supplier?.name || "",
      request?.code || "",
      formatItemsForExport(getOrderItems(order)),
      calculateAmounts(getOrderItems(order)).subtotalAmount,
      -Math.abs(Number(order.discountAmount) || 0),
      Number(order.vatAmount) || 0,
      getOrderTotal(order),
      order.status || ""
    ];
  }));
}

function exportSuppliersToExcel() {
  downloadExcelFile("danh-sach-nha-cung-cap.xls", "Nhà cung cấp", [
    "Tên nhà cung cấp",
    "Mã số thuế",
    "Nhóm hàng",
    "Người liên hệ",
    "Số điện thoại",
    "Email"
  ], state.suppliers.map((supplier) => [
    supplier.name || "",
    supplier.taxCode || "",
    supplier.category || "",
    supplier.contact || "",
    supplier.phone || "",
    supplier.email || ""
  ]));
}

function exportData(kind) {
  const handlers = {
    requests: exportRequestsToExcel,
    tenders: exportTendersToExcel,
    orders: exportOrdersToExcel,
    suppliers: exportSuppliersToExcel
  };
  handlers[kind]?.();
}

function collectUnitsFromData(data) {
  const units = [];
  const collections = [
    ...(data.requests || []),
    ...(data.orders || [])
  ];
  collections.forEach((record) => {
    (record.items || []).forEach((item) => {
      if (item.unit) units.push(item.unit);
    });
  });
  return units;
}

function makeId(prefix) {
  return prefix + "-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function makeCode(prefix, collection) {
  return `${prefix}-2606-${String(collection.length + 1).padStart(3, "0")}`;
}

function currentDateValue() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function rememberUnit(unit) {
  const nextUnit = String(unit || "").trim();
  if (!nextUnit) return;
  if (!state.units.some((item) => item.toLowerCase() === nextUnit.toLowerCase())) {
    state.units.push(nextUnit);
  }
}

function renderUnitOptions() {
  document.getElementById("unitOptions").innerHTML = [...state.units]
    .sort((a, b) => a.localeCompare(b, "vi"))
    .map((unit) => `<option value="${unit}"></option>`)
    .join("");
}

function getRequestItems(request) {
  if (Array.isArray(request.items) && request.items.length) {
    return request.items.map((item) => {
      const quantity = Number(item.quantity) || 0;
      const oldAmount = Number(item.estimatedPrice) || 0;
      const unitPrice = item.unitPrice !== undefined ? Number(item.unitPrice) : (quantity ? oldAmount / quantity : 0);
      return {
        ...item,
        specification: item.specification || "",
        quantity,
        unitPrice,
        estimatedPrice: quantity * unitPrice || oldAmount
      };
    });
  }
  if (!request.item) return [];
  const quantity = Number(request.quantity) || 0;
  const oldAmount = Number(request.estimatedPrice) || 0;
  return [{
    item: request.item,
    specification: request.specification || "",
    quantity,
    unit: request.unit || "",
    unitPrice: quantity ? oldAmount / quantity : 0,
    estimatedPrice: oldAmount
  }];
}

function getOrderItems(order) {
  if (Array.isArray(order.items) && order.items.length) return order.items;
  const request = findRequest(order.requestId);
  return request ? getRequestItems(request) : [];
}

function calculateAmounts(items, discount = 0, vat = 0) {
  const subtotalAmount = items.reduce((sum, item) => sum + Number(item.estimatedPrice || 0), 0);
  const discountAmount = -Math.abs(Number(discount) || 0);
  const vatAmount = Math.max(0, Number(vat) || 0);
  return { subtotalAmount, discountAmount, vatAmount, totalAmount: subtotalAmount + discountAmount + vatAmount };
}

function getOrderTotal(order) {
  const items = getOrderItems(order);
  if (!items.length) return Number(order.totalAmount || 0);
  return calculateAmounts(items, order.discountAmount, order.vatAmount).totalAmount;
}

function updateDocumentTotals(prefix) {
  const form = document.getElementById(prefix + 'Modal');
  const amounts = calculateAmounts(collectEditableItems(prefix + 'Items'), parseNumber(form.elements.discountAmount.value), parseNumber(form.elements.vatAmount.value));
  document.getElementById(prefix + 'Subtotal').textContent = formatMoney(amounts.subtotalAmount);
  document.getElementById(prefix + 'TotalAmount').textContent = formatMoney(amounts.totalAmount);
  return amounts;
}

function fillDocumentAmounts(prefix, record = {}) {
  record = record || {};
  const form = document.getElementById(prefix + 'Modal');
  form.elements.discountAmount.value = record.discountAmount ? '-' + formatNumber(record.discountAmount) : '';
  form.elements.vatAmount.value = formatNumber(record.vatAmount);
  updateDocumentTotals(prefix);
}

function updateReceiptOrderPreview() {
  const order = findOrder(document.getElementById('receiptOrderSelect').value);
  document.getElementById('receiptGoodsName').value = getRequestGoodsName(requestForOrder(order));
  const button = document.getElementById('receiptViewOrder');
  const preview = document.getElementById('receiptOrderPreview');
  button.disabled = !order;
  button.setAttribute('aria-expanded', 'false');
  button.textContent = 'Mở Hợp đồng mua hàng';
  preview.hidden = true;
  preview.innerHTML = '';
  if (!order) return;
  const supplier = findSupplier(order.supplierId);
  const items = getOrderItems(order);
  const amounts = calculateAmounts(items, order.discountAmount, order.vatAmount);
  preview.innerHTML = `<h4>Hợp đồng mua hàng</h4>
    <p>Số hợp đồng: <strong>${escapeXml(order.contractNo || order.code || '')}</strong> · Ngày hợp đồng: ${escapeXml(formatDateDisplay(order.orderDate))} · Ngày giao dự kiến: ${escapeXml(formatDateDisplay(order.expectedDate))}</p>
    <p>Nhà cung cấp: ${escapeXml(supplier?.name || 'Chưa ghi nhận')} · Mã số thuế: ${escapeXml(supplier?.taxCode || 'Chưa ghi nhận')}</p>
    <div class="table-wrap"><table><thead><tr><th>Mặt hàng</th><th>Quy cách</th><th>Số lượng</th><th>Đơn vị</th><th>Đơn giá</th><th>Thành tiền</th></tr></thead><tbody>
    ${items.map(item => `<tr><td>${escapeXml(item.item)}</td><td>${escapeXml(item.specification || '')}</td><td>${escapeXml(item.quantity)}</td><td>${escapeXml(item.unit)}</td><td>${formatMoney(item.unitPrice)}</td><td>${formatMoney(item.estimatedPrice)}</td></tr>`).join('') || '<tr><td colspan="6">Hợp đồng cũ chưa có danh mục chi tiết.</td></tr>'}
    </tbody></table></div>
    <p>Tiền hàng chưa thuế: ${items.length ? formatMoney(amounts.subtotalAmount) : 'Chưa ghi nhận'} · Tiền chiết khấu: ${formatMoney(amounts.discountAmount)} · Tiền thuế VAT: ${formatMoney(amounts.vatAmount)}</p>
    <p><strong>Tổng tiền hàng: ${formatMoney(getOrderTotal(order))}</strong> · Trạng thái: ${escapeXml(order.status || '')}</p>`;
}

function fillReceiptFromOrder() {
  const order = findOrder(document.getElementById('receiptOrderSelect').value);
  fillEditableItems('receiptItems', order ? getOrderItems(order) : []);
  fillDocumentAmounts('receipt', order);
  updateReceiptOrderPreview();
}

function openEditReceipt(id) {
  const receipt = state.receipts.find(item => item.id === id);
  if (!receipt) return;
  showOnlyModal('receiptModal');
  editingReceiptId = id;
  fillReceiptOrderOptions(receipt.orderId);
  const form = document.getElementById('receiptModal');
  form.elements.orderId.value = receipt.orderId;
  form.elements.receivedDate.value = formatDateDisplay(receipt.receivedDate);
  for (const field of ['acceptanceChair', 'condition', 'conclusion']) form.elements[field].value = receipt[field] || '';
  fillEditableItems('receiptItems', receipt.items || []);
  fillDocumentAmounts('receipt', receipt);
  updateReceiptOrderPreview();
}

function getRequestGoodsName(request) {
  if (!request) return '';
  if (String(request.goodsName || '').trim()) return request.goodsName.trim();
  const items = getRequestItems(request);
  return (items[0]?.item || '') + (items.length > 1 ? ' và các mặt hàng khác' : '');
}
function requestForOrder(order) {
  return findRequest(order?.requestId) || findRequest(findTender(order?.tenderId)?.requestId);
}
function getRequestTotal(request) {
  return getRequestItems(request).reduce((sum, item) => sum + Number(item.estimatedPrice || 0), 0);
}

function getRequestItemSummary(request) {
  const items = getRequestItems(request);
  if (!items.length) return "Chưa có mặt hàng";

  const first = items[0];
  const specification = first.specification ? `<br><small>${escapeXml(first.specification)}</small>` : "";
  const suffix = items.length > 1 ? `<br><small>+${items.length - 1} mặt hàng khác</small>` : "";
  return `${escapeXml(first.item)}${specification}<br><small>${escapeXml(first.quantity)} ${escapeXml(first.unit)}</small>${suffix}`;
}

function getRequestSelectText(request) {
  const items = getRequestItems(request);
  const firstName = items[0]?.item || "Chưa có mặt hàng";
  return items.length > 1 ? `${firstName} +${items.length - 1}` : firstName;
}

function findSupplier(id) {
  return state.suppliers.find((supplier) => supplier.id === id);
}

function findRequest(id) {
  return state.requests.find((request) => request.id === id);
}

function findOrder(id) {
  return state.orders.find((order) => order.id === id);
}

function findTender(id) {
  return state.tenders.find((tender) => tender.id === id);
}

function findTenderByRequest(requestId) {
  return state.tenders.find((tender) => tender.requestId === requestId && tender.selectedSupplierId);
}

function getSelectedTenderQuote(tender) {
  return tender?.quotes?.find((quote) => quote.supplierId === tender.selectedSupplierId);
}

function statusBadge(status) {
  return `<span class="status ${statusClass[status] || "progress"}">${escapeXml(status)}</span>`;
}

function render() {
  renderCloudStatus();
  renderUnitOptions();
  renderDashboard();
  renderRequests();
  renderTenders();
  renderOrders();
  renderSuppliers();
  renderReceipts();
  renderPayments();
  fillSelects();
  setupMainSearches();
  applyMainSearches();
  refreshReportOptions();
  renderReport();
  renderInquiry();
}

function normalizeSearchText(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd').replace(/Đ/g, 'D').toLocaleLowerCase('vi').replace(/\s+/g, ' ').trim();
}

function setupMainSearches() {
  document.querySelectorAll('.view').forEach(view => {
    if (['reportsView', 'inquiryView'].includes(view.id) || view.querySelector('.main-search')) return;
    const name = view.id.replace(/View$/, '');
    const form = document.createElement('form');
    form.className = 'main-search';
    form.setAttribute('role', 'search');
    form.setAttribute('aria-label', 'Tìm kiếm ' + viewTitles[name]);
    const label = document.createElement('label');
    label.htmlFor = name + 'Search';
    label.textContent = 'Từ khóa';
    const input = document.createElement('input');
    input.type = 'search'; input.id = label.htmlFor;
    input.placeholder = name === 'dashboard' ? 'Tìm trong Cần xử lý và chi phí…' : 'Nhập mã, tên, phòng ban, nội dung…';
    input.autocomplete = 'off';
    const submit = document.createElement('button');
    submit.type = 'submit'; submit.className = 'primary-button'; submit.textContent = 'Tìm kiếm';
    const clear = document.createElement('button');
    clear.type = 'button'; clear.className = 'ghost-button'; clear.textContent = 'Xóa tìm kiếm';
    const status = document.createElement('span');
    status.className = 'search-status'; status.setAttribute('role', 'status');
    form.append(label, input, submit, clear, status);
    form.addEventListener('submit', event => {
      event.preventDefault(); form.dataset.query = input.value; applyMainSearches();
    });
    clear.addEventListener('click', () => {
      input.value = ''; form.dataset.query = ''; applyMainSearches(); input.focus();
    });
    input.addEventListener('input', () => {
      if (!input.value) { form.dataset.query = ''; applyMainSearches(); }
    });
    view.prepend(form);
  });
}

function mainSearchRecords(name) {
  if (name === 'requests') return sortByNewestRequestDate(state.requests);
  return state[name] || [];
}

function mainSearchRecordText(record, name) {
  // Include full item descriptions and linked documents, even if the table
  // displays only a summary of them. This never changes the saved records.
  const order = name === 'receipts' || name === 'payments' ? findOrder(record.orderId) : name === 'orders' ? record : null;
  const request = findRequest(record.requestId || order?.requestId || findTender(order?.tenderId)?.requestId);
  const supplier = findSupplier(record.supplierId || record.selectedSupplierId || order?.supplierId);
  return JSON.stringify([record, request, supplier]);
}

function applyMainSearches() {
  const tables = { requests: 'requestsTable', tenders: 'tendersTable', orders: 'ordersTable',
    suppliers: 'supplierCards', receipts: 'receiptsTable', payments: 'paymentsTable' };
  document.querySelectorAll('.view').forEach(view => {
    const form = view.querySelector('.main-search');
    if (!form) return;
    const name = view.id.replace(/View$/, '');
    const terms = normalizeSearchText(form.dataset.query).split(' ').filter(Boolean);
    const records = mainSearchRecords(name);
    const rows = name === 'dashboard'
      ? [...view.querySelectorAll('.timeline-item, .bar-row')]
      : [...document.getElementById(tables[name]).children].filter(row => !row.querySelector('[colspan]'));
    let matches = 0;
    rows.forEach((row, index) => {
      const cells = name === 'dashboard' ? row : [...row.cells].slice(0, -1);
      const visibleText = name === 'dashboard' ? cells.textContent : cells.map(cell => cell.textContent).join(' ');
      const text = normalizeSearchText(visibleText + ' ' + (name === 'dashboard' ? '' : mainSearchRecordText(records[index] || {}, name)));
      const type = name === 'payments' ? document.getElementById('paymentTypeFilter').value : '';
      row.hidden = (name !== 'dashboard' && !recordInPeriod(records[index], name)) || !terms.every(term => text.includes(term)) || !!(type && (isOtherPayment(records[index]) ? 'other' : 'contract') !== type);
      if (!row.hidden) matches++;
    });
    form.querySelector('.search-status').textContent = (terms.length || periodActive())
      ? (matches ? `${matches}/${rows.length} kết quả` : 'Không tìm thấy dữ liệu phù hợp.') + (name === 'dashboard' ? ' · Số liệu tổng hợp giữ nguyên.' : '')
      : '';
  });
}

function renderDashboard() {
  const requests = state.requests.filter(r => recordInPeriod(r, 'requests'));
  const orders = state.orders.filter(r => recordInPeriod(r, 'orders'));
  const payments = state.payments.filter(r => dateInPeriod(r.documentDate));
  const pendingRequests = requests.filter((request) => request.status === "Chờ duyệt").length;
  const activeOrders = orders.filter((order) => order.status !== "Đã nhận").length;
  const totalSpend = orders.reduce((sum, order) => sum + Number(getOrderTotal(order)), 0);
  const otherSpend = payments.filter(isOtherPayment).reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const unpaid = state.payments.reduce((sum, payment) => sum + Math.max(0, Number(payment.amount) - paymentPaidAmount(payment)), 0);

  document.getElementById("metricsGrid").innerHTML = [
    ["Giấy xin mua chờ duyệt", pendingRequests, "Cần quản lý xử lý"],
    ["Hợp đồng đang theo dõi", activeOrders, "Hợp đồng chưa hoàn tất"],
    ["Tổng chi phí", formatMoney(totalSpend + otherSpend), "Hợp đồng và thanh toán khác"],
    ["Công nợ hiện tại", formatMoney(unpaid), "Toàn bộ thời gian"]
  ].map(([label, value, hint]) => `
    <article class="metric-card">
      <span>${label}</span>
      <strong>${value}</strong>
      <small>${hint}</small>
    </article>
  `).join("");

  const activities = [
    ...requests.filter((request) => request.status === "Chờ duyệt").map((request) => ({
      title: `${escapeXml(request.code)} đang chờ duyệt`,
      detail: `${escapeXml(request.department)} cần mua ${getRequestSelectText(request)}`,
      value: formatMoney(getRequestTotal(request))
    })),
    ...orders.filter((order) => order.status === "Đang giao").map((order) => ({
      title: `${order.contractNo || order.code} đang giao`,
      detail: findSupplier(order.supplierId)?.name || "Nhà cung cấp",
      value: formatDateDisplay(order.expectedDate)
    })),
    ...payments.filter((payment) => updatePaymentStatus(payment) !== "Đã thanh toán").map((payment) => ({
      title: `${payment.invoiceNo || payment.description || "Chứng từ"} cần thanh toán`,
      detail: isOtherPayment(payment) ? paymentSupplier(payment)?.name || payment.payeeName || "Thanh toán khác" : findOrder(payment.orderId)?.contractNo || findOrder(payment.orderId)?.code || "Hợp đồng",
      value: formatMoney(Math.max(0, payment.amount - paymentPaidAmount(payment)))
    }))
  ];

  document.getElementById("pendingCount").textContent = `${activities.length} việc`;
  document.getElementById("activityList").innerHTML = activities.length ? activities.map((item) => `
    <div class="timeline-item">
      <span class="timeline-dot"></span>
      <div>
        <p>${escapeXml(item.title)}</p>
        <span>${escapeXml(item.detail)}</span>
      </div>
      <strong>${escapeXml(item.value)}</strong>
    </div>
  `).join("") : `<p>Không có việc cần xử lý.</p>`;

  const spendBySupplier = state.suppliers.map((supplier) => {
    const total = orders
      .filter((order) => order.supplierId === supplier.id)
      .reduce((sum, order) => sum + Number(getOrderTotal(order)), 0) + payments.filter(p => isOtherPayment(p) && p.supplierId === supplier.id).reduce((sum, p) => sum + Number(p.amount || 0), 0);
    return { supplier, total };
  }).filter((row) => row.total > 0)
    .sort((a, b) => b.total - a.total || a.supplier.name.localeCompare(b.supplier.name, 'vi'));
  const displayedSupplierSpend = spendBySupplier.slice(0, 25);
  if (spendBySupplier.length > 25) {
    displayedSupplierSpend.push({
      supplier: { name: 'Các nhà cung cấp khác' },
      total: spendBySupplier.slice(25).reduce((sum, row) => sum + row.total, 0)
    });
  }
  const maxSpend = Math.max(...displayedSupplierSpend.map((row) => row.total), 1);

  document.getElementById("supplierSpend").innerHTML = displayedSupplierSpend.length ? displayedSupplierSpend.map(({ supplier, total }) => `
    <div class="bar-row">
      <div class="bar-meta">
        <strong>${escapeXml(supplier.name)}</strong>
        <span>${formatMoney(total)}</span>
      </div>
      <div class="bar-track"><div class="bar-fill" style="width: ${(total / maxSpend) * 100}%"></div></div>
    </div>
  `).join("") : `<p>Chưa có dữ liệu chi phí.</p>`;

  const departments = new Map();
  for (const order of orders) {
    const request = findRequest(order.requestId) || findRequest(findTender(order.tenderId)?.requestId);
    const department = String(request?.department || '').trim() || 'Chưa xác định phòng ban';
    const amount = Number(getOrderTotal(order));
    departments.set(department, (departments.get(department) || 0) + (Number.isFinite(amount) ? amount : 0));
  }
  for (const payment of payments.filter(isOtherPayment)) {
    const department = payment.department || 'Chưa xác định phòng ban';
    departments.set(department, (departments.get(department) || 0) + Number(payment.amount || 0));
  }
  const departmentTotals = [...departments].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'vi'));
  const maxDepartmentSpend = Math.max(...departmentTotals.map(([, total]) => Math.abs(total)), 1);
  document.getElementById('departmentSpend').innerHTML = departmentTotals.length ? departmentTotals.map(([department, total]) => `
    <div class="bar-row">
      <div class="bar-meta"><strong>${escapeXml(department)}</strong><span>${formatMoney(total)}</span></div>
      <div class="bar-track"><div class="bar-fill" style="width: ${Math.abs(total) / maxDepartmentSpend * 100}%"></div></div>
    </div>
  `).join('') : '<p>Chưa có dữ liệu chi phí theo phòng ban.</p>';
}

function renderRequests() {
  document.getElementById("requestsTable").innerHTML = sortByNewestRequestDate(state.requests).map((request) => `
    <tr>
      <td><strong>${escapeXml(request.code)}</strong></td>
      <td>${escapeXml(formatDateDisplay(request.requestDate))}</td>
      <td>${escapeXml(request.department)}</td>
      <td>${getRequestGoodsName(request) ? `<strong>${escapeXml(getRequestGoodsName(request))}</strong><br><small>${getRequestItems(request).length} mặt hàng</small>` : getRequestItemSummary(request)}</td>
      <td>${formatMoney(getRequestTotal(request))}</td>
      <td>${statusBadge(request.status)}</td>
      <td>
        <div class="row-actions">
          <button class="mini-button" data-action="edit-request" data-id="${escapeXml(request.id)}" type="button">Sửa</button>
          <button class="mini-button" data-action="approve-request" data-id="${escapeXml(request.id)}" type="button">Duyệt</button>
          <button class="mini-button" data-action="reject-request" data-id="${escapeXml(request.id)}" type="button">Từ chối</button>
          <button class="mini-button danger-button" data-action="delete-request" data-id="${escapeXml(request.id)}" type="button">Xóa</button>
        </div>
      </td>
    </tr>
  `).join("");
}

function renderOrders() {
  document.getElementById("ordersTable").innerHTML = state.orders.map((order) => {
    const supplier = findSupplier(order.supplierId);
    const request = requestForOrder(order);
    return `
      <tr>
        <td><strong>${escapeXml(order.contractNo || order.code)}</strong></td>
        <td>${escapeXml(supplier?.name || "Không rõ")}</td>
        <td>${escapeXml(request?.code || "Không rõ")}</td>
        <td>${escapeXml(getRequestGoodsName(request) || '—')}</td>
        <td>${escapeXml(formatDateDisplay(order.expectedDate))}</td>
        <td>${formatMoney(getOrderTotal(order))}</td>
        <td>${statusBadge(order.status)}</td>
        <td>
          <div class="row-actions">
            <button class="mini-button" data-action="edit-order" data-id="${escapeXml(order.id)}" type="button">Sửa</button>
            <button class="mini-button" data-action="send-order" data-id="${escapeXml(order.id)}" type="button">Gửi NCC</button>
            <button class="mini-button" data-action="receive-order" data-id="${escapeXml(order.id)}" type="button">Đã nhận</button>
          </div>
        </td>
      </tr>
    `;
  }).join("");
}

function renderTenders() {
  document.getElementById("tendersTable").innerHTML = state.tenders.map((tender) => {
    const request = findRequest(tender.requestId);
    const supplier = findSupplier(tender.selectedSupplierId);
    const selectedQuote = getSelectedTenderQuote(tender);
    return `
      <tr><td>${escapeXml(formatDateDisplay(tender.tenderDate) || "Chưa có ngày")}</td>
        <td><strong>${escapeXml(request?.code || "Không rõ")}</strong><br><small>${escapeXml(request?.department || "")}</small></td>
        <td>${escapeXml(getRequestGoodsName(request) || '—')}</td>
        <td>${tender.quotes?.length || 0}</td>
        <td>${escapeXml(supplier?.name || "Chưa chọn")}</td>
        <td>${selectedQuote ? formatMoney(selectedQuote.price) : ""}</td>
        <td>${escapeXml(tender.selectionReason || "")}</td>
        <td>${statusBadge(tender.status || "Đang đánh giá")}</td>
        <td>
          <div class="row-actions">
            <button class="mini-button" data-action="edit-tender" data-id="${escapeXml(tender.id)}" type="button">Sửa</button>
            <button class="mini-button danger-button" data-action="delete-tender" data-id="${escapeXml(tender.id)}" type="button">Xóa</button>
          </div>
        </td>
      </tr>
    `;
  }).join("");
}

function normalizeTaxCode(value) {
  return String(value || "").replace(/\s/g, "").toUpperCase();
}

function renderSuppliers() {
  document.getElementById("supplierCards").innerHTML = state.suppliers.map((supplier, index) => `
    <tr>
      <td>${index + 1}</td>
      <td><strong>${escapeXml(supplier.name)}</strong></td>
      <td>${escapeXml(supplier.taxCode || '—')}</td>
      <td>${escapeXml(supplier.category || '—')}</td>
      <td>${escapeXml(supplier.contact || '—')}</td>
      <td class="supplier-phone">${escapeXml(supplier.phone || '—')}</td>
      <td>${escapeXml(supplier.email || '—')}</td>
      <td><div class="row-actions">
        <button class="mini-button" data-action="edit-supplier" data-id="${escapeXml(supplier.id)}" type="button">Sửa</button>
        <button class="mini-button danger-button" data-action="delete-supplier" data-id="${escapeXml(supplier.id)}" type="button">Xóa</button>
      </div></td>
    </tr>
  `).join("") || '<tr><td colspan="8" class="empty-suppliers">Chưa có nhà cung cấp. Chọn “Thêm nhà cung cấp” để tạo mới.</td></tr>';
}

function renderReceipts() {
  document.getElementById("receiptsTable").innerHTML = state.receipts.map((receipt) => {
    const order = findOrder(receipt.orderId);
    return `
      <tr>
        <td><strong>${escapeXml(order?.contractNo || order?.code || "Không rõ")}</strong></td>
        <td>${escapeXml(getRequestGoodsName(requestForOrder(order)) || '—')}</td>
        <td>${escapeXml(formatDateDisplay(receipt.receivedDate))}</td>
        <td>${escapeXml(receipt.acceptanceChair || '')}</td>
        <td>${receipt.items ? receipt.items.map(item => escapeXml(item.item) + ': ' + escapeXml(item.quantity) + ' ' + escapeXml(item.unit)).join('<br>') : escapeXml(receipt.receivedQty + ' (dữ liệu cũ)')}</td>
        <td>${receipt.totalAmount != null ? formatMoney(receipt.totalAmount) : '—'}</td>
        <td>${statusBadge(receipt.condition)}</td>
        <td>${escapeXml(receipt.conclusion || '')}${receipt.note ? '<br>' + escapeXml(receipt.note) : ''}</td>
        <td><button class="mini-button" data-action="edit-receipt" data-id="${escapeXml(receipt.id)}" type="button">Xem / Sửa</button></td>
      </tr>
    `;
  }).join("");
}

let pendingPaymentPayee = null;
function setPaymentType() {
  const form = document.getElementById('paymentModal');
  const other = form.elements.paymentType.value === 'other';
  document.getElementById('paymentContractFields').hidden = other;
  document.getElementById('paymentContractFields').disabled = other;
  document.getElementById('paymentOtherFields').hidden = !other;
  document.getElementById('paymentOtherFields').disabled = !other;
  form.elements.invoiceNo.required = !other;
  form.elements.invoiceDate.required = !other;
  form.elements.dueDate.readOnly = !other;
  updatePaymentReceipt();
}
function selectPaymentPayee(supplier) {
  document.getElementById('paymentPayeeId').value = supplier.id || '';
  document.getElementById('paymentPayeeName').value = supplier.name || '';
  document.getElementById('paymentPayeeTax').value = supplier.taxCode || '';
}
document.getElementById('paymentType').addEventListener('change', setPaymentType);
document.getElementById('paymentTypeFilter').addEventListener('change', applyMainSearches);
document.getElementById('paymentChoosePayee').addEventListener('click', () => {
  openTenderSupplierPicker(null);
  supplierPickerCallback = selectPaymentPayee;
});
document.getElementById('paymentChooseDepartment').addEventListener('click', () => {
  departmentTarget = 'paymentDepartment';
  document.getElementById('departmentQuery').value = '';
  renderDepartmentPicker();
  document.getElementById('departmentPicker').showModal();
  document.getElementById('departmentQuery').focus();
});
document.getElementById('paymentAddPayee').addEventListener('click', () => {
  document.getElementById('paymentPayeeAddForm').reset();
  document.getElementById('paymentPayeeAddError').textContent = '';
  document.getElementById('paymentPayeeAdd').showModal();
});
document.getElementById('closePaymentPayeeAdd').addEventListener('click', () => document.getElementById('paymentPayeeAdd').close());
document.getElementById('paymentPayeeAddForm').addEventListener('submit', event => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.currentTarget));
  const name = data.name.trim(), taxCode = normalizeTaxCode(data.taxCode);
  if (!name) { document.getElementById('paymentPayeeAddError').textContent = 'Vui lòng nhập tên người nhận tiền.'; return; }
  const existing = state.suppliers.find(s => taxCode ? normalizeTaxCode(s.taxCode) === taxCode : !s.taxCode && normalizeSearchText(s.name) === normalizeSearchText(name));
  pendingPaymentPayee = existing ? null : {id:makeId('sup'),name,taxCode,category:'Khác',contact:'',phone:'',email:''};
  selectPaymentPayee(existing || pendingPaymentPayee);
  document.getElementById('paymentPayeeAdd').close();
});
function isOtherPayment(payment) { return payment.paymentType === 'other'; }
function paymentSupplier(payment) { return findSupplier(isOtherPayment(payment) ? payment.supplierId : findOrder(payment.orderId)?.supplierId); }
function paymentDepartment(payment) {
  const order = findOrder(payment.orderId);
  return isOtherPayment(payment) ? payment.department || '' : (findRequest(order?.requestId) || findRequest(findTender(order?.tenderId)?.requestId))?.department || '';
}
function renderPayments() {
  document.getElementById("paymentsTable").innerHTML = state.payments.map((payment) => {
    const order = findOrder(payment.orderId);
    return `
      <tr>
        <td>${isOtherPayment(payment) ? 'Thanh toán khác' : 'Theo hợp đồng mua hàng'}</td>
        <td>${escapeXml(paymentSupplier(payment)?.name || payment.payeeName || '—')}</td>
        <td>${escapeXml(paymentDepartment(payment) || '—')}</td>
        <td>${escapeXml(formatDateDisplay(payment.documentReceivedDate))}</td>
        <td>${escapeXml(formatDateDisplay(payment.documentDate))}</td>
        <td>${formatMoney(payment.amount)}</td>
        <td>${escapeXml(order?.contractNo || order?.code || (isOtherPayment(payment) ? "—" : "Không rõ"))}</td>
        <td><strong>${escapeXml(payment.invoiceNo)}</strong></td>
        <td>${escapeXml(formatDateDisplay(payment.invoiceDate))}</td>
        <td>${escapeXml(payment.description || '')}</td>
        <td>${escapeXml(formatDateDisplay(payment.dueDate))}</td>
        <td>${escapeXml(formatDateDisplay(payment.paymentDate))}</td>
        <td>${statusBadge(updatePaymentStatus(payment))}</td>
        <td>
          <div class="row-actions">
            <button class="mini-button" data-action="edit-payment" data-id="${escapeXml(payment.id)}" type="button">Sửa</button>
            <button class="mini-button danger-button" data-action="delete-payment" data-id="${escapeXml(payment.id)}" type="button">Xóa</button>
          </div>
        </td>
      </tr>
    `;
  }).join("");
}

function fillSelects() {
  fillTenderRequestOptions();
  fillOrderTenderOptions();
  document.getElementById("orderSupplierSelect").innerHTML = state.suppliers.map((supplier) => (
    `<option value="${escapeXml(supplier.id)}">${escapeXml(supplier.name)}</option>`
  )).join("");

  fillReceiptOrderOptions();
  fillPaymentOrderOptions();
}

function fillPaymentOrderOptions() {
  const used = new Set(state.payments.filter(p => p.id !== editingPaymentId).map(p => p.orderId));
  const orders = state.orders.filter(order => !used.has(order.id));
  document.getElementById('paymentOrderSelect').innerHTML = orders.map(order =>
    `<option value="${escapeXml(order.id)}">${escapeXml(order.contractNo || order.code)}</option>`
  ).join('') || '<option value="">Không còn hợp đồng chưa lập chứng từ thanh toán</option>';
  document.querySelector('#paymentModal [type="submit"]').disabled = !orders.length;
  updatePaymentReceipt();
}

function selectedPaymentReceipt() {
  const orderId = document.getElementById('paymentOrderSelect').value;
  return state.receipts.find(receipt => receipt.orderId === orderId);
}

function validReceiptAmount(receipt) {
  return receipt && receipt.totalAmount !== null && receipt.totalAmount !== undefined &&
    receipt.totalAmount !== '' && Number.isFinite(Number(receipt.totalAmount)) && Number(receipt.totalAmount) >= 0;
}

function updatePaymentReceipt() {
  if (document.getElementById('paymentType').value === 'other') { document.querySelector('#paymentModal [type="submit"]').disabled = false; return; }
  const order = findOrder(document.getElementById('paymentOrderSelect').value);
  const supplier = findSupplier(order?.supplierId);
  const receipt = selectedPaymentReceipt();
  document.getElementById('paymentSupplierName').value = supplier?.name || '';
  document.getElementById('paymentSupplierTaxCode').value = supplier?.taxCode || 'Chưa có mã số thuế';
  document.getElementById('paymentReceiptAmount').value = validReceiptAmount(receipt) ? formatMoney(receipt.totalAmount) : 'Chưa có số tiền nghiệm thu';
  document.getElementById('paymentReceiptCondition').value = receipt?.condition || 'Chưa nghiệm thu';
  document.getElementById('paymentReceiptConclusion').value = receipt?.conclusion || receipt?.note || '';
  document.getElementById('paymentReceiptHint').textContent = !receipt
    ? 'Hợp đồng chưa có biên bản nghiệm thu. Cần nghiệm thu trước khi lưu chứng từ thanh toán.'
    : !validReceiptAmount(receipt) ? 'Biên bản nghiệm thu chưa có tổng tiền hợp lệ. Hãy bổ sung tại mục Nghiệm thu hàng.'
    : 'Số tiền thanh toán lấy từ Tổng tiền hàng của biên bản nghiệm thu, đã gồm chiết khấu và VAT.';
  document.querySelector('#paymentModal [type="submit"]').disabled = !order || !validReceiptAmount(receipt);
  const button = document.getElementById('paymentViewReceipt');
  button.disabled = !receipt;
  button.setAttribute('aria-expanded', 'false');
  button.textContent = 'Mở biên bản nghiệm thu';
  const preview = document.getElementById('paymentReceiptPreview');
  preview.hidden = true;
  preview.innerHTML = receipt ? `<h4>Biên bản Nghiệm thu hàng</h4>
    <p>Hợp đồng: <strong>${escapeXml(order?.contractNo || order?.code || '')}</strong> · Ngày nhận: ${escapeXml(formatDateDisplay(receipt.receivedDate))}</p>
    <p>Chủ nhiệm nghiệm thu: ${escapeXml(receipt.acceptanceChair || 'Chưa ghi nhận')}</p>
    <div class="table-wrap"><table><thead><tr><th>Mặt hàng</th><th>Quy cách</th><th>Số lượng</th><th>Đơn vị</th><th>Đơn giá</th><th>Thành tiền</th></tr></thead><tbody>
    ${(receipt.items || []).map(item => `<tr><td>${escapeXml(item.item)}</td><td>${escapeXml(item.specification || '')}</td><td>${escapeXml(item.quantity)}</td><td>${escapeXml(item.unit)}</td><td>${formatMoney(item.unitPrice)}</td><td>${formatMoney(item.estimatedPrice)}</td></tr>`).join('') || '<tr><td colspan="6">Biên bản cũ chưa có danh mục chi tiết.</td></tr>'}
    </tbody></table></div>
    <p>Tiền hàng chưa thuế: ${receipt.subtotalAmount == null ? 'Chưa ghi nhận' : formatMoney(receipt.subtotalAmount)} · Chiết khấu: ${formatMoney(receipt.discountAmount)} · VAT: ${formatMoney(receipt.vatAmount)}</p>
    <p><strong>Tổng tiền hàng: ${validReceiptAmount(receipt) ? formatMoney(receipt.totalAmount) : 'Chưa ghi nhận'}</strong></p>
    <p>Kết quả: ${escapeXml(receipt.condition || '')}</p><p class="receipt-conclusion">Kết luận: ${escapeXml(receipt.conclusion || receipt.note || '')}</p>` : '';
}

document.getElementById('paymentOrderSelect').addEventListener('change', updatePaymentReceipt);
document.getElementById('paymentViewReceipt').addEventListener('click', () => {
  const preview = document.getElementById('paymentReceiptPreview');
  preview.hidden = !preview.hidden;
  const button = document.getElementById('paymentViewReceipt');
  button.setAttribute('aria-expanded', String(!preview.hidden));
  button.textContent = preview.hidden ? 'Mở biên bản nghiệm thu' : 'Đóng biên bản nghiệm thu';
});

function fillReceiptOrderOptions(includeOrderId = "") {
  const recordedOrderIds = new Set(state.receipts.map((receipt) => receipt.orderId));
  const availableOrders = state.orders.filter((order) => (
    order.id === includeOrderId || !recordedOrderIds.has(order.id)
  ));
  document.getElementById("receiptOrderSelect").innerHTML = availableOrders.map((order) => (
    `<option value="${escapeXml(order.id)}">${escapeXml(order.contractNo || order.code)}</option>`
  )).join("") || '<option value="">Không còn hợp đồng chưa ghi nhận biên bản nghiệm thu</option>';
  document.querySelector('#receiptModal [type="submit"]').disabled = !availableOrders.length;
}

function fillTenderRequestOptions(includeRequestId = "") {
  const requestsWithTender = new Set(state.tenders.map((tender) => tender.requestId));
  const approvedRequests = sortByNewestRequestDate(state.requests).filter((request) => (
    request.status === "Đã duyệt" && (!requestsWithTender.has(request.id) || request.id === includeRequestId)
  ));
  const options = approvedRequests.map((request) => (
    `<option value="${escapeXml(request.id)}">${escapeXml(request.code)} - ${escapeXml(getRequestSelectText(request))}</option>`
  )).join("");
  document.getElementById("tenderRequestSelect").innerHTML = options || '<option value="">Không còn giấy xin mua đã duyệt chưa ghi kết quả</option>';
}

function fillOrderTenderOptions(includeTenderId = "") {
  const usedTenderIds = new Set(state.orders.map((order) => order.tenderId).filter(Boolean));
  const usedRequestIds = new Set(state.orders.map((order) => order.requestId).filter(Boolean));
  const availableTenders = state.tenders.filter((tender) => (
    tender.selectedSupplierId && (
      tender.id === includeTenderId || (!usedTenderIds.has(tender.id) && !usedRequestIds.has(tender.requestId))
    )
  ));
  document.getElementById("orderTenderSelect").innerHTML = availableTenders.map((tender) => {
    const request = findRequest(tender.requestId);
    const supplier = findSupplier(tender.selectedSupplierId);
    return `<option value="${escapeXml(tender.id)}">${escapeXml(request?.code || "Không rõ")} - ${escapeXml(supplier?.name || "NCC")}</option>`;
  }).join("") || '<option value="">Không còn kết quả đấu thầu chưa tạo hợp đồng mua hàng</option>';
}

function switchView(view) {
  document.querySelectorAll(".nav-item").forEach((item) => item.classList.toggle("active", item.dataset.view === view));
  document.querySelectorAll(".view").forEach((section) => section.classList.remove("active"));
  document.getElementById(`${view}View`).classList.add("active");
  document.getElementById("pageTitle").textContent = viewTitles[view];
  document.getElementById('periodFilter').hidden = view === 'inquiry';
}

function openModal(id) {
  document.getElementById("modalBackdrop").hidden = false;
  document.querySelectorAll(".modal").forEach((modal) => modal.classList.remove("active"));
  document.getElementById(id).classList.add("active");

  if (id === 'paymentModal') {
    editingPaymentId = null;
    pendingPaymentPayee = null;
    document.getElementById(id).reset();
    setPaymentType();
    document.getElementById('paymentModalTitle').textContent = 'Thêm chứng từ thanh toán';
    document.getElementById('paymentLegacyNote').hidden = true;
    fillPaymentOrderOptions();
    document.querySelector('#paymentModal [name="documentReceivedDate"]').value = formatDateDisplay(currentDateValue());
    document.querySelector('#paymentModal [name="documentDate"]').value = formatDateDisplay(currentDateValue());
    updatePaymentDueDate();
  }

  if (id === "requestModal") {
    editingRequestId = null;
    document.getElementById("requestModalTitle").textContent = "Tạo giấy xin mua hàng";
    document.getElementById("requestSubmitBtn").textContent = "Lưu giấy xin mua";
    document.getElementById("requestCodeInput").value = "";
    document.getElementById("requestDateInput").value = formatDateDisplay(currentDateValue());
    resetRequestItems();
  }

  if (id === "supplierModal") {
    editingSupplierId = null;
    supplierModalContext = null;
    document.getElementById("supplierModalTitle").textContent = "Thêm nhà cung cấp";
    document.getElementById("supplierSubmitBtn").textContent = "Lưu NCC";
  }

  if (id === "cloudModal") {
    document.querySelector('#cloudModal [name="supabaseUrl"]').value = cloudConfig.supabaseUrl || "";
    document.querySelector('#cloudModal [name="supabaseAnonKey"]').value = cloudConfig.supabaseAnonKey || "";
  }

  if (id === "tenderModal") {
    document.getElementById("tenderDate").value = currentDateValue();
    fillTenderRequestOptions();
    resetTenderQuotes();
    fillTenderRequestDetails();
  }

  if (id === "receiptModal") {
    editingReceiptId = null;
    document.getElementById('receiptModal').reset();
    fillReceiptOrderOptions();
    document.querySelector('#receiptModal [name="receivedDate"]').value = formatDateDisplay(currentDateValue());
    fillReceiptFromOrder();
  }

  if (id === "orderModal") {
    document.getElementById('orderModal').reset();
    document.getElementById('orderTenderSelect').required = true;
    editingOrderId = null;
    fillOrderTenderOptions();
    document.querySelector("#orderModal .modal-header h3").textContent = "Tạo hợp đồng mua hàng";
    document.getElementById("orderSubmitBtn").textContent = "Lưu hợp đồng";
    document.querySelector('#orderModal [name="orderDate"]').value = formatDateDisplay(currentDateValue());
    document.querySelector('#orderModal [name="expectedDate"]').value = "";
    applyTenderSuggestionToOrder();
  }
}

function closeModal() {
  editingPaymentId = null;
  editingReceiptId = null;
  document.getElementById("modalBackdrop").hidden = true;
  editingRequestId = null;
  editingOrderId = null;
  editingSupplierId = null;
  supplierModalContext = null;
  document.querySelectorAll(".modal").forEach((modal) => {
    modal.classList.remove("active");
    modal.reset();
  });
}

function showOnlyModal(id) {
  document.getElementById("modalBackdrop").hidden = false;
  document.querySelectorAll(".modal").forEach((modal) => modal.classList.remove("active"));
  document.getElementById(id).classList.add("active");
}

function editableItemTemplate() {
  return `
    <tr>
      <td><input name="item" required placeholder="Tên mặt hàng" /></td>
      <td><input name="specification" placeholder="Quy cách, model..." /></td>
      <td><input name="quantity" required min="1" type="number" /></td>
      <td><input name="unit" required list="unitOptions" placeholder="cái, hộp, kg..." /></td>
      <td><input name="unitPrice" required inputmode="numeric" placeholder="0" /></td>
      <td><input name="lineAmount" readonly tabindex="-1" /></td>
      <td><button class="icon-button remove-editable-item" type="button" title="Xóa dòng">x</button></td>
    </tr>
  `;
}

function addEditableItemRow(tbodyId, item = {}) {
  const tbody = document.getElementById(tbodyId);
  tbody.insertAdjacentHTML("beforeend", editableItemTemplate());
  const row = tbody.querySelector("tr:last-child");
  if (tbodyId === 'receiptItems') {
    row.querySelector('[name="quantity"]').min = '0';
    row.querySelector('[name="quantity"]').step = 'any';
  }
  row.querySelector('[name="item"]').value = item.item || "";
  row.querySelector('[name="specification"]').value = item.specification || "";
  row.querySelector('[name="quantity"]').value = item.quantity ?? "";
  row.querySelector('[name="unit"]').value = item.unit || "";
  row.querySelector('[name="unitPrice"]').value = item.unitPrice === 0 ? '0' : formatNumber(item.unitPrice);
  updateEditableItemRowTotal(row);
}

function fillEditableItems(tbodyId, items) {
  const tbody = document.getElementById(tbodyId);
  tbody.innerHTML = "";
  items.forEach((item) => addEditableItemRow(tbodyId, item));
  if (!items.length) addEditableItemRow(tbodyId);
}

function collectEditableItems(tbodyId) {
  return [...document.querySelectorAll(`#${tbodyId} tr`)].map((row) => {
    const quantity = Number(row.querySelector('[name="quantity"]').value);
    const unit = row.querySelector('[name="unit"]').value.trim();
    const unitPrice = parseNumber(row.querySelector('[name="unitPrice"]').value);
    rememberUnit(unit);
    return {
      item: row.querySelector('[name="item"]').value.trim(),
      specification: row.querySelector('[name="specification"]').value.trim(),
      quantity,
      unit,
      unitPrice,
      estimatedPrice: quantity * unitPrice
    };
  }).filter((item) => item.item);
}

function updateEditableItemRowTotal(row) {
  const quantity = Number(row.querySelector('[name="quantity"]').value || 0);
  const unitPrice = parseNumber(row.querySelector('[name="unitPrice"]').value);
  row.querySelector('[name="lineAmount"]').value = formatMoney(quantity * unitPrice);
}

function updateEditableItemsTotal(tbodyId, totalId) {
  const total = collectEditableItems(tbodyId).reduce((sum, item) => sum + Number(item.estimatedPrice || 0), 0);
  document.getElementById(totalId).textContent = formatMoney(total);
}

function paymentPaidAmount(payment) {
  return payment.paymentDate ? Number(payment.amount) : Number(payment.paidAmount || 0);
}

function updatePaymentStatus(payment) {
  if (payment.paymentDate) return 'Đã thanh toán';
  const paid = paymentPaidAmount(payment);
  if (paid > 0 && paid >= Number(payment.amount)) return 'Đã thanh toán';
  if (paid > 0) return 'Thanh toán một phần';
  return payment.dueDate && toStorageDate(payment.dueDate) < currentDateValue() ? 'Quá hạn' : 'Chưa thanh toán';
}

function validPaymentDate(value) {
  const iso = toStorageDate(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const date = new Date(iso + 'T00:00:00Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0,10) === iso;
}

function paymentDueDate(value) {
  if (!validPaymentDate(value)) return '';
  const date = new Date(toStorageDate(value) + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + 15);
  return date.toISOString().slice(0,10);
}

function updatePaymentDueDate(event) {
  const form = document.getElementById('paymentModal');
  if (form.elements.paymentType.value !== 'other' || event?.target === form.elements.documentReceivedDate || !form.elements.dueDate.value) form.elements.dueDate.value = formatDateDisplay(paymentDueDate(form.elements.documentReceivedDate.value));
  form.querySelectorAll('[data-payment-date]').forEach(input => input.setCustomValidity(
    !input.disabled && input.value && !validPaymentDate(input.value) ? 'Nhập ngày hợp lệ theo định dạng dd/MM/yyyy.' : ''
  ));
}

function openEditPayment(id) {
  const payment = state.payments.find(p => p.id === id);
  if (!payment) return;
  openModal('paymentModal');
  editingPaymentId = id;
  fillPaymentOrderOptions();
  const form = document.getElementById('paymentModal');
  document.getElementById('paymentModalTitle').textContent = 'Sửa chứng từ thanh toán';
  form.elements.paymentType.value = isOtherPayment(payment) ? 'other' : 'contract';
  setPaymentType();
  for (const key of ['orderId','invoiceNo','description']) form.elements[key].value = payment[key] ?? '';
  if (isOtherPayment(payment)) {
    selectPaymentPayee(paymentSupplier(payment) || {id:payment.supplierId,name:payment.payeeName,taxCode:payment.payeeTaxCode});
    form.elements.amount.value = formatNumber(payment.amount);
    form.elements.department.value = payment.department || '';
  }
  updatePaymentReceipt();
  for (const key of ['documentReceivedDate','documentDate','invoiceDate','paymentDate']) form.elements[key].value = formatDateDisplay(payment[key]);
  form.elements.dueDate.value = formatDateDisplay(payment.dueDate);
  updatePaymentDueDate();
  document.getElementById('paymentLegacyNote').hidden = !!payment.paymentDate || !Number(payment.paidAmount);
}

document.getElementById('paymentModal').addEventListener('input', updatePaymentDueDate);
document.getElementById('paymentModal').addEventListener('change', updatePaymentDueDate);

function requestItemTemplate() {
  return `
    <tr class="request-item-row">
      <td><input name="item" required placeholder="Tên mặt hàng cần mua" /></td>
      <td><input name="specification" placeholder="Quy cách, model..." /></td>
      <td><input name="quantity" required min="1" type="number" /></td>
      <td><input name="unit" required list="unitOptions" placeholder="cái, hộp, kg..." /></td>
      <td><input name="unitPrice" required inputmode="numeric" placeholder="0" /></td>
      <td><input name="lineAmount" readonly tabindex="-1" /></td>
      <td><button class="icon-button remove-request-item" type="button" title="Xóa dòng">x</button></td>
    </tr>
  `;
}

function addRequestItemRow(item = {}) {
  document.getElementById("requestItems").insertAdjacentHTML("beforeend", requestItemTemplate());
  const row = document.querySelector("#requestItems tr:last-child");
  row.querySelector('[name="item"]').value = item.item || "";
  row.querySelector('[name="specification"]').value = item.specification || "";
  row.querySelector('[name="quantity"]').value = item.quantity ?? "";
  row.querySelector('[name="unit"]').value = item.unit || "";
  row.querySelector('[name="unitPrice"]').value = formatNumber(item.unitPrice);
  updateRequestItemRowTotal(row);
  updateRequestEstimatedTotal();
}

function resetRequestItems() {
  document.getElementById("requestItems").innerHTML = "";
  addRequestItemRow();
}

function fillRequestItems(items) {
  document.getElementById("requestItems").innerHTML = "";
  items.forEach((item) => addRequestItemRow(item));
  if (!items.length) addRequestItemRow();
  updateRequestEstimatedTotal();
}

function openEditRequest(requestId) {
  const request = findRequest(requestId);
  if (!request) return;

  document.getElementById("modalBackdrop").hidden = false;
  document.querySelectorAll(".modal").forEach((modal) => modal.classList.remove("active"));
  document.getElementById("requestModal").classList.add("active");

  editingRequestId = requestId;
  document.getElementById("requestModalTitle").textContent = "Sửa giấy xin mua hàng";
  document.getElementById("requestSubmitBtn").textContent = "Cập nhật giấy xin mua";
  document.getElementById("requestCodeInput").value = request.code || "";
  document.getElementById("requestDateInput").value = formatDateDisplay(request.requestDate || currentDateValue());
  document.querySelector('#requestModal [name="department"]').value = request.department || "";
  document.getElementById("requestGoodsName").value = getRequestGoodsName(request);
  document.querySelector('#requestModal [name="reason"]').value = request.reason || "";
  fillRequestItems(getRequestItems(request));
}

function openSupplierFromOrder() {
  editingSupplierId = null;
  supplierModalContext = "order";
  document.getElementById("supplierModal").reset();
  document.getElementById("supplierModalTitle").textContent = "Thêm nhà cung cấp cho hợp đồng mua hàng";
  document.getElementById("supplierSubmitBtn").textContent = "Lưu và chọn NCC";
  showOnlyModal("supplierModal");
}

let tenderSupplierTargetIndex = null;
function openSupplierFromTender() {
  tenderSupplierTargetIndex = null;
  editingSupplierId = null;
  supplierModalContext = "tender";
  document.getElementById("supplierModal").reset();
  document.getElementById("supplierModalTitle").textContent = "Thêm nhà cung cấp cho kết quả đấu thầu";
  document.getElementById("supplierSubmitBtn").textContent = "Lưu và thêm báo giá";
  showOnlyModal("supplierModal");
}

function openEditSupplier(supplierId) {
  const supplier = findSupplier(supplierId);
  if (!supplier) return;

  editingSupplierId = supplierId;
  supplierModalContext = null;
  showOnlyModal("supplierModal");
  document.getElementById("supplierModalTitle").textContent = "Sửa nhà cung cấp";
  document.getElementById("supplierSubmitBtn").textContent = "Cập nhật NCC";
  document.querySelector('#supplierModal [name="name"]').value = supplier.name || "";
  document.querySelector('#supplierModal [name="taxCode"]').value = supplier.taxCode || "";
  document.querySelector('#supplierModal [name="category"]').value = supplier.category || "";
  document.querySelector('#supplierModal [name="contact"]').value = supplier.contact || "";
  document.querySelector('#supplierModal [name="phone"]').value = supplier.phone || "";
  document.querySelector('#supplierModal [name="email"]').value = supplier.email || "";
}

function deleteSupplier(supplierId) {
  const supplier = findSupplier(supplierId);
  if (!supplier) return;

  if (state.payments.some(payment => isOtherPayment(payment) && payment.supplierId === supplierId)) { alert('Nhà cung cấp đang được dùng trong chứng từ thanh toán. Không thể xóa.'); return; }
  const isConfirmed = window.confirm(`Bạn có chắc muốn xóa nhà cung cấp ${escapeXml(supplier.name)}?`);
  if (!isConfirmed) return;

  state.suppliers = state.suppliers.filter((item) => item.id !== supplierId);
  state.tenders.forEach((tender) => {
    tender.quotes = (tender.quotes || []).filter((quote) => quote.supplierId !== supplierId);
    if (tender.selectedSupplierId === supplierId) {
      tender.selectedSupplierId = tender.quotes[0]?.supplierId || "";
      tender.status = tender.selectedSupplierId ? "Đã chọn" : "Đang đánh giá";
    }
  });
}

function getSupplierOptions(selectedId = "") {
  return state.suppliers.map((supplier) => (
    `<option value="${escapeXml(supplier.id)}" ${supplier.id === selectedId ? "selected" : ""}>${escapeXml(supplier.name)}</option>`
  )).join("");
}

function tenderQuoteTemplate(quote = {}, selectedSupplierId = "") {
  const quoteSupplierId = quote.supplierId || "";
  const isSelected = quoteSupplierId && quoteSupplierId === selectedSupplierId;
  return `
    <tr class="tender-quote-row">
      <td><input name="selectedQuote" type="radio" ${isSelected ? "checked" : ""} /></td>
      <td><div class="tender-supplier-control">
        <div class="tender-supplier-value"><input class="tender-supplier-name" aria-label="Nhà cung cấp báo giá" readonly placeholder="Chọn nhà cung cấp" value="${escapeXml(findSupplier(quoteSupplierId || state.suppliers[0]?.id)?.name || '')}" /><button type="button" class="tender-supplier-add" aria-label="Thêm nhà cung cấp cho dòng báo giá" title="Thêm nhà cung cấp mới">+</button></div>
        <button class="mini-button tender-supplier-choose" type="button" aria-haspopup="dialog">⌕ Chọn nhà cung cấp</button>
        <select name="supplierId" hidden aria-label="Mã nhà cung cấp báo giá">${getSupplierOptions(quoteSupplierId)}</select>
      </div></td>
      <td><input name="price" required inputmode="numeric" placeholder="0" value="${formatNumber(quote.price)}" /></td>
      <td><input name="deliveryDays" required min="0" type="number" value="${escapeXml(quote.deliveryDays ?? "")}" /></td>
      <td><input name="paymentTerm" placeholder="VD: 30 ngày" value="${escapeXml(quote.paymentTerm || "")}" /></td>
      <td><input name="note" placeholder="Điều kiện, bảo hành..." value="${escapeXml(quote.note || "")}" /></td>
      <td><button class="icon-button remove-tender-quote" type="button" title="Xóa dòng">x</button></td>
    </tr>
  `;
}

let departmentTarget = 'requestDepartment';
function getRequestDepartments() {
  const names = new Map();
  for (const value of [...state.requests.map(request => request.department), ...state.payments.filter(isOtherPayment).map(payment => payment.department), document.getElementById('requestDepartment').value, document.getElementById('paymentDepartment').value]) {
    const name = String(value || '').trim().replace(/\s+/g, ' ');
    const key = normalizeSearchText(name);
    if (key && !names.has(key)) names.set(key, name);
  }
  return [...names.values()].sort((a, b) => a.localeCompare(b, 'vi'));
}
function renderDepartmentPicker() {
  const terms = normalizeSearchText(document.getElementById('departmentQuery').value).split(' ').filter(Boolean);
  const matches = getRequestDepartments().filter(name => terms.every(term => normalizeSearchText(name).includes(term)));
  document.getElementById('departmentResults').innerHTML = matches.map(name => '<tr><td>' + escapeXml(name) + '</td><td><button type="button" class="mini-button" data-pick-department="' + escapeXml(name) + '" aria-label="Chọn ' + escapeXml(name) + '">Chọn</button></td></tr>').join('') || '<tr><td colspan="2">Không tìm thấy phòng ban. Bạn có thể thêm phòng ban mới.</td></tr>';
  document.getElementById('departmentCount').textContent = matches.length + ' phòng ban';
}
function openDepartmentAdd(value = '') {
  document.getElementById('departmentAddForm').reset();
  document.getElementById('newDepartmentName').value = value;
  document.getElementById('newDepartmentName').setCustomValidity('');
  document.getElementById('departmentAdd').showModal();
  document.getElementById('newDepartmentName').focus();
}
document.getElementById('chooseDepartmentBtn').addEventListener('click', () => {
  departmentTarget = 'requestDepartment';
  document.getElementById('departmentQuery').value = '';
  renderDepartmentPicker();
  document.getElementById('departmentPicker').showModal();
  document.getElementById('departmentQuery').focus();
});
document.getElementById('departmentQuery').addEventListener('input', renderDepartmentPicker);
document.getElementById('closeDepartmentPicker').addEventListener('click', () => document.getElementById('departmentPicker').close());
document.getElementById('departmentResults').addEventListener('click', event => {
  const button = event.target.closest('[data-pick-department]');
  if (!button) return;
  document.getElementById(departmentTarget).value = button.dataset.pickDepartment;
  document.getElementById('departmentPicker').close();
});
document.getElementById('addDepartmentBtn').addEventListener('click', () => { departmentTarget = 'requestDepartment'; openDepartmentAdd(); });
document.getElementById('newDepartmentFromPicker').addEventListener('click', () => openDepartmentAdd(document.getElementById('departmentQuery').value));
document.getElementById('closeDepartmentAdd').addEventListener('click', () => document.getElementById('departmentAdd').close());
document.getElementById('newDepartmentName').addEventListener('input', event => event.target.setCustomValidity(''));
document.getElementById('departmentAddForm').addEventListener('submit', event => {
  event.preventDefault();
  const input = document.getElementById('newDepartmentName');
  const name = input.value.trim().replace(/\s+/g, ' ');
  if (!name) {
    input.setCustomValidity('Vui lòng nhập tên phòng ban.');
    input.reportValidity();
    return;
  }
  const existing = getRequestDepartments().find(value => normalizeSearchText(value) === normalizeSearchText(name));
  document.getElementById(departmentTarget).value = existing || name;
  document.getElementById('departmentAdd').close();
  document.getElementById('departmentPicker').close();
  document.getElementById(departmentTarget === 'requestDepartment' ? 'chooseDepartmentBtn' : 'paymentChooseDepartment').focus();
});
document.getElementById('requestModal').addEventListener('submit', event => {
  if (!document.getElementById('requestDepartment').value.trim()) {
    event.preventDefault();
    event.stopImmediatePropagation();
    document.getElementById('chooseDepartmentBtn').click();
  }
});

let tenderSupplierPickerRow = null;
let supplierPickerCallback = null;
function renderTenderSupplierPicker() {
  const terms = normalizeSearchText(document.getElementById('tenderSupplierQuery').value).split(' ').filter(Boolean);
  const matches = state.suppliers.filter(supplier => {
    const text = normalizeSearchText(supplier.name + ' ' + (supplier.taxCode || ''));
    return terms.every(term => text.includes(term));
  });
  document.getElementById('tenderSupplierResults').innerHTML = matches.map(supplier => '<tr><td>' + escapeXml(supplier.name) + '</td><td>' + escapeXml(supplier.taxCode || '—') + '</td><td><button type="button" class="mini-button" data-pick-supplier="' + escapeXml(supplier.id) + '" aria-label="Chọn ' + escapeXml(supplier.name) + '">Chọn</button></td></tr>').join('') || '<tr><td colspan="3">Không tìm thấy nhà cung cấp phù hợp.</td></tr>';
  document.getElementById('tenderSupplierCount').textContent = matches.length + ' nhà cung cấp';
}
function openTenderSupplierPicker(row) {
  supplierPickerCallback = null;
  tenderSupplierPickerRow = row;
  document.getElementById('tenderSupplierQuery').value = '';
  renderTenderSupplierPicker();
  document.getElementById('tenderSupplierPicker').showModal();
  document.getElementById('tenderSupplierQuery').focus();
}

function reindexTenderQuoteRadios() {
  document.querySelectorAll("#tenderQuotes tr").forEach((row, index) => {
    row.querySelector('[name="selectedQuote"]').value = String(index);
  });
}

function addTenderQuoteRow(quote = {}, selectedSupplierId = "") {
  document.getElementById("tenderQuotes").insertAdjacentHTML("beforeend", tenderQuoteTemplate(quote, selectedSupplierId));
  reindexTenderQuoteRadios();
}

function resetTenderQuotes() {
  const firstSupplier = state.suppliers[0]?.id || "";
  document.querySelector('#tenderModal [name="selectionReason"]').value = "";
  document.getElementById("tenderQuotes").innerHTML = "";
  addTenderQuoteRow({ supplierId: firstSupplier }, firstSupplier);
  addTenderQuoteRow();
}

function fillTenderQuotes(tender) {
  document.getElementById("tenderQuotes").innerHTML = "";
  tender.quotes.forEach((quote) => addTenderQuoteRow(quote, tender.selectedSupplierId));
  if (!tender.quotes.length) resetTenderQuotes();
  reindexTenderQuoteRadios();
}

function collectTenderQuotes() {
  return [...document.querySelectorAll("#tenderQuotes tr")].map((row) => ({
    supplierId: row.querySelector('[name="supplierId"]').value,
    price: parseNumber(row.querySelector('[name="price"]').value),
    deliveryDays: Number(row.querySelector('[name="deliveryDays"]').value),
    paymentTerm: row.querySelector('[name="paymentTerm"]').value.trim(),
    note: row.querySelector('[name="note"]').value.trim()
  })).filter((quote) => quote.supplierId);
}

function collectTenderDraft() {
  return {
    tenderDate: document.getElementById("tenderDate").value,
    requestId: document.getElementById("tenderRequestSelect").value,
    requestCode: document.getElementById("tenderRequestCode").value,
    department: document.getElementById("tenderRequestDepartment").value,
    items: collectEditableItems("tenderRequestItems"),
    quotes: collectTenderQuotes(),
    selectedIndex: Number(document.querySelector('#tenderQuotes [name="selectedQuote"]:checked')?.value || 0),
    selectionReason: document.querySelector('#tenderModal [name="selectionReason"]').value
  };
}

function restoreTenderDraft(draft, newSupplierId = "") {
  showOnlyModal("tenderModal");
  document.getElementById("tenderDate").value = draft.tenderDate || "";
  document.getElementById("tenderRequestSelect").value = draft.requestId || "";
  document.getElementById("tenderGoodsName").value = getRequestGoodsName(findRequest(draft.requestId));
  document.getElementById("tenderRequestCode").value = draft.requestCode || "";
  document.getElementById("tenderRequestDepartment").value = draft.department || "";
  fillEditableItems("tenderRequestItems", draft.items || []);
  updateEditableItemsTotal("tenderRequestItems", "tenderRequestTotal");

  const quotes = [...(draft.quotes || [])];
  const replaceRow = newSupplierId && Number.isInteger(tenderSupplierTargetIndex) && quotes[tenderSupplierTargetIndex];
  if (replaceRow) quotes[tenderSupplierTargetIndex] = { ...quotes[tenderSupplierTargetIndex], supplierId: newSupplierId };
  else if (newSupplierId) quotes.push({ supplierId: newSupplierId, price: 0, deliveryDays: 0, paymentTerm: "", note: "" });
  const selectedSupplierId = (!replaceRow && newSupplierId) || quotes[draft.selectedIndex]?.supplierId || quotes[0]?.supplierId || "";
  document.getElementById("tenderQuotes").innerHTML = "";
  quotes.forEach((quote) => addTenderQuoteRow(quote, selectedSupplierId));
  if (!quotes.length) addTenderQuoteRow();
  document.querySelector('#tenderModal [name="selectionReason"]').value = draft.selectionReason || "";
}

function openEditTender(tenderId) {
  const tender = findTender(tenderId);
  if (!tender) return;

  showOnlyModal("tenderModal");
  document.getElementById("tenderDate").value = toStorageDate(tender.tenderDate || "");
  fillTenderRequestOptions(tender.requestId);
  document.getElementById("tenderRequestSelect").value = tender.requestId;
  fillTenderRequestDetails();
  document.querySelector('#tenderModal [name="selectionReason"]').value = tender.selectionReason || "";
  fillTenderQuotes(tender);
}

function fillTenderRequestDetails() {
  const request = findRequest(document.getElementById("tenderRequestSelect").value);
  document.getElementById("tenderGoodsName").value = getRequestGoodsName(request);
  document.getElementById("tenderRequestCode").value = request?.code || "";
  document.getElementById("tenderRequestDepartment").value = request?.department || "";
  fillEditableItems("tenderRequestItems", request ? getRequestItems(request) : []);
  updateEditableItemsTotal("tenderRequestItems", "tenderRequestTotal");
}

function applyTenderSuggestionToOrder() {
  const tender = findTender(document.getElementById("orderTenderSelect").value);
  document.getElementById("orderGoodsName").value = getRequestGoodsName(findRequest(tender?.requestId));
  const hint = document.getElementById("orderTenderHint");

  if (!tender) {
    hint.textContent = "Chưa có kết quả đấu thầu được chọn.";
    fillEditableItems("orderItems", []);
    updateDocumentTotals("order");
    return;
  }

  const request = findRequest(tender.requestId);
  const supplier = findSupplier(tender.selectedSupplierId);
  const selectedQuote = getSelectedTenderQuote(tender);
  document.getElementById("orderSupplierSelect").value = tender.selectedSupplierId;
  fillEditableItems("orderItems", request ? getRequestItems(request) : []);
  updateDocumentTotals("order");
  hint.textContent = `Đã chọn theo kết quả đấu thầu: ${escapeXml(supplier?.name || "NCC")}${selectedQuote ? " - " + formatMoney(selectedQuote.price) : ""}.`;
}

function openEditOrder(orderId) {
  const order = findOrder(orderId);
  if (!order) return;

  showOnlyModal("orderModal");
  editingOrderId = orderId;
  document.getElementById("orderGoodsName").value = getRequestGoodsName(requestForOrder(order));
  document.getElementById("contractNoInput").value = order.contractNo || order.code || "";
  const tenderId = order.tenderId || findTenderByRequest(order.requestId)?.id || "";
  fillOrderTenderOptions(tenderId);
  const tenderSelect = document.getElementById("orderTenderSelect");
  tenderSelect.required = Boolean(tenderId);
  if (!tenderId) tenderSelect.innerHTML = '<option value="">Hợp đồng cũ chưa có kết quả đấu thầu</option>';
  document.querySelector("#orderModal .modal-header h3").textContent = "Sửa hợp đồng mua hàng";
  document.getElementById("orderSubmitBtn").textContent = "Cập nhật hợp đồng";
  document.getElementById("orderTenderSelect").value = tenderId;
  document.getElementById("orderSupplierSelect").value = order.supplierId || "";
  document.querySelector('#orderModal [name="orderDate"]').value = formatDateDisplay(order.orderDate);
  document.querySelector('#orderModal [name="expectedDate"]').value = formatDateDisplay(order.expectedDate);
  fillEditableItems("orderItems", getOrderItems(order));
  fillDocumentAmounts("order", order);
  document.getElementById("orderTenderHint").textContent = "Đang sửa hợp đồng mua hàng hiện có.";
}

function collectRequestItems() {
  return [...document.querySelectorAll("#requestItems tr")].map((row) => {
    const quantity = Number(row.querySelector('[name="quantity"]').value);
    const unit = row.querySelector('[name="unit"]').value.trim();
    const unitPrice = parseNumber(row.querySelector('[name="unitPrice"]').value);
    rememberUnit(unit);
    return {
      item: row.querySelector('[name="item"]').value.trim(),
      specification: row.querySelector('[name="specification"]').value.trim(),
      quantity,
      unit,
      unitPrice,
      estimatedPrice: quantity * unitPrice
    };
  }).filter((item) => item.item);
}

function updateRequestItemRowTotal(row) {
  const quantity = Number(row.querySelector('[name="quantity"]').value || 0);
  const unitPrice = parseNumber(row.querySelector('[name="unitPrice"]').value);
  row.querySelector('[name="lineAmount"]').value = formatMoney(quantity * unitPrice);
}

function updateRequestEstimatedTotal() {
  const total = [...document.querySelectorAll("#requestItems tr")]
    .reduce((sum, row) => {
      const quantity = Number(row.querySelector('[name="quantity"]').value || 0);
      const unitPrice = parseNumber(row.querySelector('[name="unitPrice"]').value);
      return sum + quantity * unitPrice;
    }, 0);
  document.getElementById("requestEstimatedTotal").textContent = formatMoney(total);
}

function handleFormattedPriceInput(event, afterFormat) {
  if (!event.target.matches('[name="unitPrice"], [name="price"]')) return false;
  formatNumberInput(event.target);
  if (afterFormat) afterFormat(event.target);
  return true;
}

document.getElementById("navList").addEventListener("click", (event) => {
  const button = event.target.closest("[data-view]");
  if (button) switchView(button.dataset.view);
});

document.getElementById("dashboardView").addEventListener("click", (event) => {
  const button = event.target.closest("[data-export]");
  if (button) exportData(button.dataset.export);
});

document.getElementById("quickRequestBtn").addEventListener("click", () => openModal("requestModal"));
document.getElementById("syncNowBtn").addEventListener("click", syncFromCloud);
document.getElementById("resetDataBtn").addEventListener("click", () => {
  state = structuredClone(initialData);
  saveData();
  render();
});

document.querySelectorAll("[data-open-modal]").forEach((button) => {
  button.addEventListener("click", () => openModal(button.dataset.openModal));
});
document.getElementById("addSupplierFromOrderBtn").addEventListener("click", openSupplierFromOrder);
document.getElementById("addSupplierFromTenderBtn").addEventListener("click", openSupplierFromTender);
document.getElementById("orderTenderSelect").addEventListener("change", applyTenderSuggestionToOrder);
document.getElementById("tenderRequestSelect").addEventListener("change", fillTenderRequestDetails);

document.querySelectorAll(".close-modal").forEach((button) => button.addEventListener("click", closeModal));
document.getElementById("modalBackdrop").addEventListener("click", (event) => {
  if (event.target.id === "modalBackdrop") closeModal();
});

document.getElementById("addRequestItemBtn").addEventListener("click", addRequestItemRow);
document.getElementById("requestItems").addEventListener("input", (event) => {
  handleFormattedPriceInput(event);
  if (event.target.matches('[name="quantity"], [name="unitPrice"]')) {
    updateRequestItemRowTotal(event.target.closest("tr"));
    updateRequestEstimatedTotal();
  }
});
document.getElementById("requestItems").addEventListener("click", (event) => {
  const button = event.target.closest(".remove-request-item");
  if (!button) return;

  const rows = document.querySelectorAll("#requestItems tr");
  if (rows.length > 1) button.closest("tr").remove();
  updateRequestEstimatedTotal();
});
document.getElementById("addTenderRequestItemBtn").addEventListener("click", () => {
  addEditableItemRow("tenderRequestItems");
  updateEditableItemsTotal("tenderRequestItems", "tenderRequestTotal");
});
document.getElementById("tenderRequestItems").addEventListener("input", (event) => {
  handleFormattedPriceInput(event);
  if (event.target.matches('[name="quantity"], [name="unitPrice"]')) {
    updateEditableItemRowTotal(event.target.closest("tr"));
    updateEditableItemsTotal("tenderRequestItems", "tenderRequestTotal");
  }
});
document.getElementById("tenderRequestItems").addEventListener("click", (event) => {
  const button = event.target.closest(".remove-editable-item");
  if (!button) return;
  const rows = document.querySelectorAll("#tenderRequestItems tr");
  if (rows.length > 1) button.closest("tr").remove();
  updateEditableItemsTotal("tenderRequestItems", "tenderRequestTotal");
});
document.getElementById("addOrderItemBtn").addEventListener("click", () => {
  addEditableItemRow("orderItems");
  updateDocumentTotals("order");
});
document.getElementById("orderItems").addEventListener("input", (event) => {
  handleFormattedPriceInput(event);
  if (event.target.matches('[name="quantity"], [name="unitPrice"]')) {
    updateEditableItemRowTotal(event.target.closest("tr"));
    updateDocumentTotals("order");
  }
});
document.getElementById("orderItems").addEventListener("click", (event) => {
  const button = event.target.closest(".remove-editable-item");
  if (!button) return;
  const rows = document.querySelectorAll("#orderItems tr");
  if (rows.length > 1) button.closest("tr").remove();
  updateDocumentTotals("order");
});
document.getElementById("addTenderQuoteBtn").addEventListener("click", () => addTenderQuoteRow());
document.getElementById("tenderQuotes").addEventListener("input", (event) => {
  handleFormattedPriceInput(event);
});
document.getElementById('tenderSupplierQuery').addEventListener('input', renderTenderSupplierPicker);
document.getElementById('closeTenderSupplierPicker').addEventListener('click', () => document.getElementById('tenderSupplierPicker').close());
document.getElementById('tenderSupplierResults').addEventListener('click', event => {
  const button = event.target.closest('[data-pick-supplier]');
  if (!button || (!supplierPickerCallback && !tenderSupplierPickerRow?.isConnected)) return;
  const supplier = findSupplier(button.dataset.pickSupplier);
  if (!supplier) return;
  if (supplierPickerCallback) { supplierPickerCallback(supplier); document.getElementById('tenderSupplierPicker').close(); return; }
  tenderSupplierPickerRow.querySelector('[name="supplierId"]').value = supplier.id;
  tenderSupplierPickerRow.querySelector('.tender-supplier-name').value = supplier.name;
  document.getElementById('tenderSupplierPicker').close();
});
document.getElementById('tenderSupplierPicker').addEventListener('close', () => {
  tenderSupplierPickerRow?.querySelector('.tender-supplier-choose')?.focus();
  tenderSupplierPickerRow = null;
  supplierPickerCallback = null;
});
document.getElementById("tenderQuotes").addEventListener("click", (event) => {
  if (event.target.closest('.tender-supplier-choose')) {
    openTenderSupplierPicker(event.target.closest('tr'));
    return;
  }
  if (event.target.closest('.tender-supplier-add')) {
    const index = [...document.querySelectorAll('#tenderQuotes tr')].indexOf(event.target.closest('tr'));
    openSupplierFromTender();
    tenderSupplierTargetIndex = index;
    document.getElementById('supplierSubmitBtn').textContent = 'Lưu và chọn NCC';
    return;
  }

  const button = event.target.closest(".remove-tender-quote");
  if (!button) return;

  const rows = document.querySelectorAll("#tenderQuotes tr");
  if (rows.length > 1) button.closest("tr").remove();
  reindexTenderQuoteRadios();
});

document.querySelectorAll(".modal").forEach((form) => {
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form).entries());
    let nextModalId = null;
    let selectedSupplierId = null;
    let orderDraft = null;
    let tenderDraft = null;

    if (form.dataset.kind === "cloud") {
      saveCloudConfig({
        supabaseUrl: data.supabaseUrl,
        supabaseAnonKey: data.supabaseAnonKey
      });
      closeModal();
      syncFromCloud();
      return;
    }

    if (form.dataset.kind === "requests") {
      const items = collectRequestItems();
      const requestData = {
        code: data.code,
        requestDate: toStorageDate(data.requestDate),
        department: data.department,
        goodsName: (data.goodsName || "").trim(),
        items,
        reason: data.reason
      };

      if (editingRequestId) {
        const request = findRequest(editingRequestId);
        Object.assign(request, requestData);
      } else {
        state.requests.unshift({
          id: makeId("req"),
          ...requestData,
          status: "Chờ duyệt"
        });
      }
      switchView("requests");
    }

    if (form.dataset.kind === "orders") {
      const tender = findTender(data.tenderId);
      const items = collectEditableItems("orderItems");
      const orderData = {
        contractNo: data.contractNo.trim().slice(0, 20),
        tenderId: data.tenderId,
        requestId: tender?.requestId || findOrder(editingOrderId)?.requestId || "",
        supplierId: data.supplierId,
        orderDate: toStorageDate(data.orderDate),
        expectedDate: toStorageDate(data.expectedDate),
        ...calculateAmounts(items, parseNumber(data.discountAmount), parseNumber(data.vatAmount)),
        items
      };

      if (editingOrderId) {
        const order = findOrder(editingOrderId);
        Object.assign(order, orderData);
      } else {
        state.orders.unshift({
          id: makeId("po"),
          code: makeCode("PO", state.orders),
          ...orderData,
          status: "Đã gửi NCC"
        });
      }
      switchView("orders");
    }

    if (form.dataset.kind === "tenders") {
      const request = findRequest(data.requestId);
      if (request) {
        request.code = data.requestCode;
        request.department = data.department;
        request.items = collectEditableItems("tenderRequestItems");
      }
      const quotes = collectTenderQuotes();
      const selectedIndex = Number(document.querySelector('#tenderQuotes [name="selectedQuote"]:checked')?.value || 0);
      const selectedSupplierId = quotes[selectedIndex]?.supplierId || quotes[0]?.supplierId || "";
      const tenderData = {
        tenderDate: toStorageDate(data.tenderDate),
        requestId: data.requestId,
        selectedSupplierId,
        selectionReason: data.selectionReason,
        status: selectedSupplierId ? "Đã chọn" : "Đang đánh giá",
        quotes
      };
      const existingTender = state.tenders.find((tender) => tender.requestId === data.requestId);

      if (existingTender) {
        Object.assign(existingTender, tenderData);
      } else {
        state.tenders.unshift({
          id: makeId("td"),
          ...tenderData
        });
      }
      switchView("tenders");
    }

    if (form.dataset.kind === "suppliers") {
      const taxCode = normalizeTaxCode(data.taxCode);
      const duplicate = taxCode && state.suppliers.find((supplier) =>
        supplier.id !== editingSupplierId && normalizeTaxCode(supplier.taxCode) === taxCode);
      if (duplicate) {
        alert(`Mã số thuế này đã được sử dụng cho nhà cung cấp “${duplicate.name}”. Vui lòng kiểm tra lại.`);
        form.querySelector('[name="taxCode"]').focus();
        return;
      }
      const supplierData = {
        name: data.name,
        taxCode,
        category: data.category,
        contact: data.contact,
        phone: data.phone,
        email: data.email
      };

      if (editingSupplierId) {
        const supplier = findSupplier(editingSupplierId);
        Object.assign(supplier, supplierData);
        switchView("suppliers");
      } else if (supplierModalContext === "order") {
        const supplier = {
          id: makeId("sup"),
          ...supplierData
        };
        state.suppliers.unshift(supplier);
        orderDraft = Object.fromEntries(new FormData(document.getElementById("orderModal")).entries());
        orderDraft.items = collectEditableItems("orderItems");
        nextModalId = "orderModal";
        selectedSupplierId = supplier.id;
        supplierModalContext = null;
      } else if (supplierModalContext === "tender") {
        const supplier = {
          id: makeId("sup"),
          ...supplierData
        };
        state.suppliers.unshift(supplier);
        tenderDraft = collectTenderDraft();
        nextModalId = "tenderModal";
        selectedSupplierId = supplier.id;
        supplierModalContext = null;
      } else {
        state.suppliers.unshift({
          id: makeId("sup"),
          ...supplierData
        });
        switchView("suppliers");
      }
    }

    if (form.dataset.kind === "receipts") {
      const currentReceipt = state.receipts.find((receipt) => receipt.id === editingReceiptId);
      const keepingCurrentOrder = currentReceipt?.orderId === data.orderId;
      if (!findOrder(data.orderId) || (!keepingCurrentOrder && state.receipts.some((receipt) => receipt.orderId === data.orderId))) {
        alert("Vui lòng chọn hợp đồng chưa ghi nhận biên bản nghiệm thu.");
        return;
      }
      const items = collectEditableItems('receiptItems');
      const receiptData = {
        orderId: data.orderId,
        contractNo: findOrder(data.orderId)?.contractNo || findOrder(data.orderId)?.code || '',
        receivedDate: toStorageDate(data.receivedDate),
        acceptanceChair: data.acceptanceChair.trim(),
        items,
        receivedQty: items.reduce((sum, item) => sum + item.quantity, 0),
        ...calculateAmounts(items, parseNumber(data.discountAmount), parseNumber(data.vatAmount)),
        condition: data.condition,
        conclusion: data.conclusion.trim()
      };
      if (editingReceiptId) Object.assign(state.receipts.find(item => item.id === editingReceiptId), receiptData);
      else state.receipts.unshift({ id: makeId('gr'), ...receiptData });
      const order = findOrder(data.orderId);
      if (order && data.condition === "Đạt") order.status = "Đã nhận";
      switchView("receipts");
    }

    if (form.dataset.kind === "payments") {
      updatePaymentDueDate();
      if (!form.reportValidity()) return;
      const other = data.paymentType === 'other';
      if (!other && state.payments.some(p => p.orderId === data.orderId && p.id !== editingPaymentId)) {
        alert('Hợp đồng này đã có chứng từ thanh toán. Hãy chọn hợp đồng khác.'); return;
      }
      const existing = state.payments.find(p => p.id === editingPaymentId);
      const receipt = other ? null : selectedPaymentReceipt();
      if (!other && (!validReceiptAmount(receipt) || receipt.orderId !== data.orderId)) {
        alert('Cần có biên bản nghiệm thu với tổng tiền hợp lệ trước khi lưu chứng từ thanh toán.'); return;
      }
      let payee = other ? findSupplier(data.supplierId) || (pendingPaymentPayee?.id === data.supplierId ? pendingPaymentPayee : null) : null;
      const amount = other ? Number(String(data.amount).replace(/\./g, '').replace(/,/g, '.')) : Number(receipt.totalAmount);
      if (other && (!payee || !data.department.trim() || !Number.isFinite(amount) || amount <= 0)) {
        alert('Hãy chọn người nhận tiền, phòng ban và nhập số tiền lớn hơn 0.'); return;
      }
      if (other && pendingPaymentPayee?.id === payee.id) {
        const duplicate = payee.taxCode && state.suppliers.find(s => normalizeTaxCode(s.taxCode) === normalizeTaxCode(payee.taxCode));
        if (duplicate) payee = duplicate;
        else state.suppliers.push(payee);
      }
      const paymentDate = toStorageDate(data.paymentDate);
      const payment = {
        id: editingPaymentId || makeId('pay'), paymentType: other ? 'other' : 'contract',
        orderId: other ? '' : data.orderId, receiptId: receipt?.id || '',
        supplierId: other ? payee.id : '', payeeName: other ? payee.name : '', payeeTaxCode: other ? payee.taxCode || '' : '',
        department: other ? data.department.trim() : '',
        invoiceNo: data.invoiceNo.trim(), invoiceDate: toStorageDate(data.invoiceDate),
        documentReceivedDate: toStorageDate(data.documentReceivedDate), documentDate: toStorageDate(data.documentDate),
        description: data.description.trim().slice(0,200), paymentDate,
        dueDate: other ? toStorageDate(data.dueDate) : paymentDueDate(data.documentReceivedDate), amount,
        paidAmount: paymentDate ? amount : existing?.paymentDate ? 0 : Number(existing?.paidAmount || 0)
      };
      payment.status = updatePaymentStatus(payment);
      if (existing) Object.assign(existing, payment); else state.payments.unshift(payment);
      pendingPaymentPayee = null;
      switchView('payments');
    }

    saveData();
    render();

    if (nextModalId) {
      if (tenderDraft) {
        restoreTenderDraft(tenderDraft, selectedSupplierId);
      } else {
        showOnlyModal(nextModalId);
      }
      if (orderDraft) {
        fillOrderTenderOptions(orderDraft.tenderId);
        document.getElementById("orderTenderSelect").value = orderDraft.tenderId || "";
        document.getElementById("orderGoodsName").value = getRequestGoodsName(findRequest(findTender(orderDraft.tenderId)?.requestId));
        document.querySelector('#orderModal [name="orderDate"]').value = formatDateDisplay(orderDraft.orderDate);
        document.querySelector('#orderModal [name="expectedDate"]').value = formatDateDisplay(orderDraft.expectedDate);
        fillEditableItems("orderItems", orderDraft.items || []);
        updateDocumentTotals("order");
      }
      if (nextModalId === "orderModal") {
        document.getElementById("orderSupplierSelect").value = selectedSupplierId;
      }
      document.getElementById("supplierModal").reset();
    } else {
      closeModal();
    }
  });
});

document.body.addEventListener("click", (event) => {
  const button = event.target.closest("[data-action]");
  if (!button) return;

  const { action, id } = button.dataset;

  if (action === "edit-receipt") { openEditReceipt(id); return; }

  if (action === "edit-request") {
    openEditRequest(id);
    return;
  }

  if (action === "delete-request") {
    const request = findRequest(id);
    if (!request) return;
    const isConfirmed = window.confirm(`Bạn có chắc muốn xóa giấy xin mua ${escapeXml(request.code)}?`);
    if (!isConfirmed) return;
    const linkedOrderIds = state.orders.filter((order) => order.requestId === id).map((order) => order.id);
    state.requests = state.requests.filter((item) => item.id !== id);
    state.orders = state.orders.filter((order) => order.requestId !== id);
    state.tenders = state.tenders.filter((tender) => tender.requestId !== id);
    state.receipts = state.receipts.filter((receipt) => !linkedOrderIds.includes(receipt.orderId));
    state.payments = state.payments.filter((payment) => !linkedOrderIds.includes(payment.orderId));
  }

  if (action === "edit-order") {
    openEditOrder(id);
    return;
  }

  if (action === "edit-supplier") {
    openEditSupplier(id);
    return;
  }

  if (action === "delete-supplier") {
    deleteSupplier(id);
  }

  if (action === "edit-tender") {
    openEditTender(id);
    return;
  }

  if (action === "delete-tender") {
    const tender = findTender(id);
    if (!tender) return;
    const request = findRequest(tender.requestId);
    const isConfirmed = window.confirm(`Bạn có chắc muốn xóa kết quả đấu thầu của ${request?.code || "giấy xin mua này"}?`);
    if (!isConfirmed) return;
    state.tenders = state.tenders.filter((item) => item.id !== id);
  }

  if (action === "approve-request" || action === "reject-request") {
    const request = findRequest(id);
    request.status = action === "approve-request" ? "Đã duyệt" : "Từ chối";
  }

  if (action === "send-order" || action === "receive-order") {
    const order = findOrder(id);
    order.status = action === "send-order" ? "Đã gửi NCC" : "Đã nhận";
  }

  if (action === "edit-payment") {
    openEditPayment(id);
    return;
  }

  if (action === "delete-payment") {
    const payment = state.payments.find((item) => item.id === id);
    if (!payment || !confirm(`Xóa chứng từ thanh toán ${escapeXml(payment.invoiceNo)}?`)) return;
    state.payments = state.payments.filter(item => item.id !== id);
  }

  saveData();
  render();
});

onlineStart();

// Keep a synchronized scrollbar above every wide main list and report.
(() => {
  const main = document.querySelector('main');
  const controls = new Map();
  const printStyle = document.createElement('style');
  printStyle.textContent = '@media print { .table-top-scroll, .table-pinned-header { display:none !important; } }';
  document.head.append(printStyle);
  let headerFrame = 0;
  function updateHeaders() {
    headerFrame = 0;
    for (const [wrap, control] of controls) {
      const {table, header, pinned, copy} = control;
      const bounds = wrap.getBoundingClientRect();
      const original = header.getBoundingClientRect();
      const edge = Math.max(0, bounds.top);
      const show = bounds.width > 0 && original.top < edge && bounds.bottom > edge;
      pinned.hidden = !show;
      if (!show) continue;
      pinned.style.left = (bounds.left + wrap.clientLeft) + 'px';
      pinned.style.top = Math.min(edge, bounds.bottom - original.height) + 'px';
      pinned.style.width = wrap.clientWidth + 'px';
      pinned.style.height = original.height + 'px';
      copy.style.width = table.getBoundingClientRect().width + 'px';
      copy.style.transform = 'translateX(' + (-wrap.scrollLeft) + 'px)';
      const cells = header.querySelectorAll('th,td');
      copy.querySelectorAll('th,td').forEach((cell, i) => {
        cell.style.width = cells[i].getBoundingClientRect().width + 'px';
        cell.style.height = cells[i].getBoundingClientRect().height + 'px';
      });
    }
  }
  function scheduleHeaders() {
    if (!headerFrame) headerFrame = requestAnimationFrame(updateHeaders);
  }
  document.addEventListener('scroll', scheduleHeaders, true);
  window.addEventListener('resize', scheduleHeaders);
  function refresh() {
    for (const [wrap, control] of controls) {
      if (!wrap.isConnected) {
        control.resize.disconnect();
        control.top.remove();
        control.pinned.remove();
        controls.delete(wrap);
      }
    }
    main.querySelectorAll('.view > .table-wrap, .report-table-wrap, .inquiry-results').forEach(wrap => {
      if (controls.has(wrap)) return;
      const table = wrap.querySelector('table');
      const header = table?.querySelector('thead');
      if (!header) return;
      const pinned = document.createElement('div');
      pinned.className = 'table-pinned-header';
      pinned.hidden = true;
      pinned.setAttribute('aria-hidden', 'true');
      pinned.style.cssText = 'position:fixed;overflow:hidden;z-index:20;background:#f7f9f5;pointer-events:none;box-shadow:0 2px 3px #0002;';
      const copy = document.createElement('table');
      copy.className = table.className;
      copy.style.cssText = 'table-layout:fixed;min-width:0!important;margin:0;';
      copy.append(header.cloneNode(true));
      copy.querySelectorAll('[id]').forEach(element => element.removeAttribute('id'));
      pinned.append(copy);
      wrap.before(pinned);
      const top = document.createElement('div');
      top.className = 'table-top-scroll';
      top.tabIndex = 0;
      top.setAttribute('role', 'region');
      top.setAttribute('aria-label', 'Cuộn ngang ' + (wrap.closest('.view').querySelector('h3,h2')?.textContent || 'bảng dữ liệu'));
      top.style.cssText = 'overflow-x:auto;overflow-y:hidden;height:20px;margin:8px 0;';
      const track = document.createElement('div');
      track.style.height = '1px';
      top.append(track);
      wrap.before(top);
      top.addEventListener('scroll', () => {
        if (wrap.scrollLeft !== top.scrollLeft) wrap.scrollLeft = top.scrollLeft;
      });
      wrap.addEventListener('scroll', () => {
        if (top.scrollLeft !== wrap.scrollLeft) top.scrollLeft = wrap.scrollLeft;
      });
      const resize = new ResizeObserver(() => {
        track.style.width = wrap.scrollWidth + 'px';
        top.hidden = wrap.clientWidth === 0 || wrap.scrollWidth <= wrap.clientWidth + 1;
        top.scrollLeft = wrap.scrollLeft;
        scheduleHeaders();
      });
      controls.set(wrap, {top, resize, table, header, pinned, copy});
      resize.observe(table);
      resize.observe(wrap);
    });
    scheduleHeaders();
  }
  refresh();
  // Reports and query results replace their tables when filters change.
  new MutationObserver(refresh).observe(main, {childList:true, subtree:true});
})();

document.querySelectorAll('.modal-header button').forEach(button => {
  if (button.textContent.trim() === '×') button.textContent = '× Đóng';
});

document.getElementById('receiptOrderSelect').addEventListener('change', fillReceiptFromOrder);
document.getElementById('receiptViewOrder').addEventListener('click', () => {
  const preview = document.getElementById('receiptOrderPreview');
  preview.hidden = !preview.hidden;
  const button = document.getElementById('receiptViewOrder');
  button.setAttribute('aria-expanded', String(!preview.hidden));
  button.textContent = preview.hidden ? 'Mở Hợp đồng mua hàng' : 'Đóng Hợp đồng mua hàng';
});
document.getElementById('addReceiptItemBtn').addEventListener('click', () => { addEditableItemRow('receiptItems'); updateDocumentTotals('receipt'); });
document.getElementById('receiptItems').addEventListener('input', event => {
  handleFormattedPriceInput(event);
  updateEditableItemRowTotal(event.target.closest('tr'));
  updateDocumentTotals('receipt');
});
document.getElementById('receiptItems').addEventListener('click', event => {
  const button = event.target.closest('.remove-editable-item');
  if (button && document.querySelectorAll('#receiptItems tr').length > 1) { button.closest('tr').remove(); updateDocumentTotals('receipt'); }
});
for (const prefix of ['order', 'receipt']) {
  const form = document.getElementById(prefix + 'Modal');
  for (const field of ['discountAmount', 'vatAmount']) {
    form.elements[field].addEventListener('input', event => {
      const value = parseNumber(event.target.value);
      event.target.value = value ? (field === 'discountAmount' ? '-' : '') + formatNumber(value) : '';
      updateDocumentTotals(prefix);
    });
  }
}

// Read form values without saving or changing the document being edited.
function buildDocumentPrint(kind) {
  const form=document.getElementById(kind+'Modal');
  const value=name=>form.elements[name]?.value||'';
  const text=id=>document.getElementById(id)?.value||'';
  const esc=v=>escapeXml(String(v??''));
  const money=v=>Number(v||0).toLocaleString('vi-VN');
  const field=(label,v)=>`<div class="field"><b>${esc(label)}:</b> <span>${esc(v||'—')}</span></div>`;
  const table=(headers,rows)=>`<table><thead><tr>${headers.map(h=>`<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(c=>`<td>${esc(c)}</td>`).join('')}</tr>`).join('')||`<tr><td colspan="${headers.length}">Chưa có dữ liệu</td></tr>`}</tbody></table>`;
  let body='',title='',signatures=[],landscape=false;
  function items(id,adjust=false) {
    let subtotal=0;
    const rows=[...document.querySelectorAll('#'+id+' tr')].map((row,i)=>{
      const get=n=>row.querySelector('[name="'+n+'"]')?.value||'';
      const quantity=Number(get('quantity')),price=parseNumber(get('unitPrice')),amount=quantity*price;subtotal+=amount;
      return [i+1,get('item'),get('specification'),money(quantity),get('unit'),money(price),money(amount)];
    });
    let html=table(['STT','Mặt hàng','Quy cách','Số lượng','ĐVT','Đơn giá','Thành tiền'],rows);
    html+='<div class="totals">'+field(adjust?'Tổng tiền hàng chưa thuế':'Tổng ước tính',money(subtotal)+' VND');
    if(adjust){const discount=-Math.abs(parseNumber(value('discountAmount'))),vat=parseNumber(value('vatAmount'));html+=field('Tiền chiết khấu',money(discount)+' VND')+field('Tiền thuế VAT',money(vat)+' VND')+field('Tổng tiền hàng',money(subtotal+discount+vat)+' VND')}
    return html+'</div>';
  }
  function supplier(s) { return field('Nhà cung cấp',s?.name)+field('Mã số thuế',s?.taxCode)+field('Người liên hệ',s?.contact)+field('Điện thoại',s?.phone); }
  if(kind==='request') {
    title='GIẤY XIN MUA HÀNG';
    body=field('Số giấy',value('code'))+field('Ngày giấy',formatDateDisplay(value('requestDate')))+field('Phòng ban',value('department'))+field('Tên chung hàng hóa',value('goodsName'))+items('requestItems')+field('Lý do đề nghị',value('reason'));
    signatures=['Người đề nghị','Trưởng phòng ban','Người phê duyệt'];
  } else if(kind==='tender') {
    title='KẾT QUẢ ĐẤU THẦU';landscape=true;
    body=field('Ngày đấu thầu',formatDateDisplay(value('tenderDate')))+field('Số giấy xin mua',value('requestCode'))+field('Phòng ban',value('department'))+field('Tên chung hàng hóa',text('tenderGoodsName'))+'<h3>Danh mục mua hàng</h3>'+items('tenderRequestItems');
    const rows=[...document.querySelectorAll('#tenderQuotes tr')].map((row,i)=>{
      const get=n=>row.querySelector('[name="'+n+'"]')?.value||'';const s=findSupplier(get('supplierId'));
      return [i+1,s?.name||'—',s?.taxCode||'—',money(parseNumber(get('price'))),get('deliveryDays'),get('paymentTerm'),get('note'),row.querySelector('[name="selectedQuote"]')?.checked?'Được chọn':''];
    });
    body+='<h3>Bảng báo giá nhà cung cấp</h3>'+table(['STT','Nhà cung cấp','Mã số thuế','Giá báo (VND)','Thời gian giao (ngày)','Thanh toán','Ghi chú','Kết quả'],rows)+field('Lý do chọn',value('selectionReason'));
    signatures=['Người lập','Đại diện xét thầu','Người phê duyệt'];
  } else if(kind==='order') {
    title='HỢP ĐỒNG MUA HÀNG';const tender=findTender(value('tenderId')),request=findRequest(tender?.requestId);
    body=field('Số hợp đồng',value('contractNo'))+field('Ngày hợp đồng',formatDateDisplay(value('orderDate')))+field('Giấy xin mua',request?.code)+field('Ngày đấu thầu',formatDateDisplay(tender?.tenderDate))+field('Phòng ban',request?.department)+supplier(findSupplier(value('supplierId')))+field('Ngày giao dự kiến',formatDateDisplay(value('expectedDate')))+field('Tên chung hàng hóa',text('orderGoodsName'))+items('orderItems',true);
    signatures=['Người lập','Đại diện bên mua','Đại diện nhà cung cấp'];
  } else if(kind==='receipt') {
    title='BIÊN BẢN NGHIỆM THU HÀNG';const order=findOrder(value('orderId'));
    body=field('Số hợp đồng',order?.contractNo||order?.code)+supplier(findSupplier(order?.supplierId))+field('Ngày nhận',formatDateDisplay(value('receivedDate')))+field('Chủ nhiệm nghiệm thu',value('acceptanceChair'))+field('Tên chung hàng hóa',text('receiptGoodsName'))+'<h3>Danh mục thực nhận</h3>'+items('receiptItems',true)+field('Kết quả nghiệm thu',value('condition'))+field('Kết luận của hội đồng nghiệm thu',value('conclusion'));
    signatures=['Chủ nhiệm nghiệm thu','Đại diện giao hàng','Đại diện nhận hàng'];
  } else if(kind==='payment') {
    title='CHỨNG TỪ THANH TOÁN';const other=value('paymentType')==='other',order=other?null:findOrder(value('orderId'));
    body=field('Loại chứng từ',other?'Thanh toán khác':'Theo hợp đồng mua hàng')+field('Ngày nhận chứng từ',formatDateDisplay(value('documentReceivedDate')))+field('Ngày lập chứng từ',formatDateDisplay(value('documentDate')))+field('Đơn vị/người nhận tiền',text(other?'paymentPayeeName':'paymentSupplierName'))+field('Mã số thuế',text(other?'paymentPayeeTax':'paymentSupplierTaxCode'))+field('Phòng ban',other?value('department'):order?reportOrderDepartment(order):'')+field('Số tiền thanh toán',other?money(parseNumber(value('amount')))+' VND':text('paymentReceiptAmount'));
    if(!other)body+=field('Hợp đồng mua hàng',order?.contractNo||order?.code)+field('Kết quả nghiệm thu',text('paymentReceiptCondition'))+field('Kết luận nghiệm thu',text('paymentReceiptConclusion'));
    body+=field('Số hóa đơn',value('invoiceNo'))+field('Ngày hóa đơn',formatDateDisplay(value('invoiceDate')))+field('Nội dung thanh toán',value('description'))+field('Hạn thanh toán',formatDateDisplay(value('dueDate')))+field('Ngày thanh toán',formatDateDisplay(value('paymentDate')));
    const saved=state.payments.find(p=>p.id===editingPaymentId);
    body+=field('Trạng thái',value('paymentDate')?'Đã thanh toán':saved?.paidAmount?'Đã ghi nhận '+money(saved.paidAmount)+' VND; chưa có ngày thanh toán':'Chưa thanh toán');
    signatures=['Người lập','Người kiểm tra','Người phê duyệt'];
  }
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>${esc(title)}</title><style>
  @page{size:A4 ${landscape?'landscape':'portrait'};margin:14mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#111;font-size:10pt;line-height:1.45;margin:0;padding:18px}header{text-align:center;margin-bottom:20px}h1{font-size:18pt;margin:12px 0}h3{font-size:11pt;margin:16px 0 8px}.field{margin:6px 0;white-space:pre-wrap;overflow-wrap:anywhere}.field span{white-space:pre-wrap}table{width:100%;table-layout:fixed;border-collapse:collapse;margin:12px 0;font-size:9pt}th,td{border:1px solid #666;padding:6px;overflow-wrap:anywhere;white-space:pre-wrap;vertical-align:top}th{background:#eef2ee}th:first-child{width:6%}thead{display:table-header-group}tr{break-inside:avoid}.totals{text-align:right;break-inside:avoid}footer{display:flex;justify-content:space-around;gap:18px;text-align:center;margin-top:25px;padding-bottom:70px;break-inside:avoid}footer>div{flex:1}small{font-size:9pt}.stamp{font-size:8pt;color:#555;margin-top:15px}@media print{body{padding:0}}</style></head><body><header><div>TAMKTVD · QUẢN LÝ MUA HÀNG</div><h1>${esc(title)}</h1></header>${body}<footer>${signatures.map(s=>`<div><b>${esc(s)}</b><br><small>(Ký, ghi rõ họ tên)</small></div>`).join('')}</footer><div class="stamp">Ngày in: ${esc(formatDateDisplay(currentDateValue()))} · Đơn vị tiền: VND</div></body></html>`;
}

const documentPrintDialog=document.createElement('dialog');
documentPrintDialog.id='documentPrintDialog';
documentPrintDialog.innerHTML='<div class="document-print-toolbar"><strong>Xem trước chứng từ</strong><button type="button" id="documentPrintConfirm" class="primary-button" disabled>In / Lưu PDF</button><button type="button" id="documentPrintClose" class="ghost-button">Đóng</button></div><p>Bản in lấy nội dung hiện đang mở trong form, bao gồm chỉnh sửa chưa lưu. In không tự lưu chứng từ. Hợp đồng chỉ trình bày các thông tin đang có trong app.</p><iframe title="Bản in chứng từ" id="documentPrintFrame"></iframe>';
document.body.append(documentPrintDialog);
document.getElementById('documentPrintClose').addEventListener('click',()=>documentPrintDialog.close());
document.getElementById('documentPrintConfirm').addEventListener('click',()=>{const target=document.getElementById('documentPrintFrame').contentWindow;target.focus();target.print()});
function showDocumentPrint(html,note='Bản in lấy nội dung hiện đang mở trong form, bao gồm chỉnh sửa chưa lưu. In không tự lưu chứng từ. Hợp đồng chỉ trình bày các thông tin đang có trong app.') {
  const frame=document.getElementById('documentPrintFrame'),print=document.getElementById('documentPrintConfirm');
  documentPrintDialog.querySelector('p').textContent=note;
  print.disabled=true;frame.onload=()=>{print.disabled=false};frame.srcdoc=html;documentPrintDialog.showModal();
}
for(const kind of ['request','tender','order','receipt','payment']) {
  const button=document.createElement('button');button.type='button';button.className='ghost-button document-print-button';button.textContent='In chứng từ';
  document.querySelector('#'+kind+'Modal .modal-header').append(button);
  button.addEventListener('click',()=>{
    showDocumentPrint(buildDocumentPrint(kind));
  });
}
