import{u as te,r as m,j as e,I as W,f as _e,k as je,_ as ke}from"./index-DmXcKKqX.js";import{w as J,f as ve}from"./gridjs.production.es.min-D1s-pBau.js";import{g as $,a as Se,f as Ne}from"./columnTranslation-BZH8ItNt.js";import{T as De}from"./bootstrap.esm-TyseuafR.js";/* empty css                       */import{C as X,b as de,a as Ee}from"./Card-BidiV1uy.js";import{B as pe}from"./Badge-DBk8sU1E.js";import{u as Ve,f as ee,a as Le}from"./useGlobalTimeFilter-DVUsjtAP.js";import"./httpClient-DwnwJ1EL.js";import"./createPopper-D5jFDoen.js";const Be=({show:u,onClose:S,anchorEl:w,columns:N,onApplyFilter:B,initialColumnVisibility:V=null})=>{const{t:_,i18n:A}=te(),T=m.useRef(null),[r,b]=m.useState({}),[j,L]=m.useState({});m.useEffect(()=>{if(N&&N.length>0){let c={};V?c={...V}:(c.operator_name=!0,c.total_calls=!0,N.forEach(D=>{c[D.column_name]=!0})),b(c),L(c)}},[N,V]);const H=()=>{if(!w)return{top:0,left:0};const c=w.getBoundingClientRect();return{top:c.bottom+8,left:c.left}},O=c=>{L({...j,[c]:!j[c]})},s=()=>{const c={operator_name:!0,total_calls:!0};N.forEach(D=>{c[D.column_name]=!0}),L(c)},I=()=>{b(j),B({columnVisibility:j}),S()},Z=()=>{L(r),S()};if(m.useEffect(()=>{const c=D=>{T.current&&!T.current.contains(D.target)&&w&&!w.contains(D.target)&&S()};if(u)return document.addEventListener("mousedown",c),()=>document.removeEventListener("mousedown",c)},[u,S,w]),!u)return null;const M=H();return e.jsxs("div",{ref:T,className:"filter-submenu columns-submenu",style:{position:"fixed",top:`${M.top}px`,left:`${M.left}px`,maxHeight:`${window.innerHeight-M.top-60}px`,zIndex:1051,minWidth:"420px"},onClick:c=>c.stopPropagation(),children:[e.jsxs("div",{className:"columns-header",children:[e.jsxs("div",{style:{display:"flex",alignItems:"center",gap:"8px"},children:[e.jsx(W,{icon:"mdi:menu",width:20,height:20,style:{color:"rgba(255,255,255,0.6)"}}),e.jsx("span",{style:{fontSize:"var(--font-size-md)",fontWeight:"500",color:"var(--bs-body-color)"},children:_("filters.filter")||"Фильтр"})]}),e.jsxs("div",{style:{display:"flex",alignItems:"center",gap:"4px"},children:[e.jsx(W,{icon:"mdi:delete-outline",width:16,height:16,style:{color:"#ef4444"}}),e.jsx("span",{className:"columns-clear-btn",onClick:s,children:_("filters.clear")||"Очистить"})]})]}),e.jsx("div",{style:{padding:"8px 16px",borderBottom:"1px solid rgba(255, 255, 255, 0.05)",display:"flex",justifyContent:"flex-end"},children:e.jsx("span",{className:"columns-clear-btn",onClick:()=>{const c={operator_name:!0,total_calls:!0};N.forEach(D=>{c[D.column_name]=!0}),L(c)},style:{color:"rgba(255,255,255,0.7)",fontSize:"var(--font-size-sm)",cursor:"pointer"},children:_("filters.selectAll")||"Выбрать все"})}),e.jsxs("div",{className:"columns-list",children:[e.jsxs("div",{className:"column-checkbox-item",onClick:c=>c.stopPropagation(),style:{display:"flex",alignItems:"center",gap:"12px",padding:"8px 16px",backgroundColor:"transparent",transition:"all 0.2s"},children:[e.jsx("div",{className:`custom-checkbox ${j.operator_name!==!1?"checked":""}`,onClick:()=>O("operator_name"),style:{width:"36px",height:"36px",borderRadius:"50%",border:j.operator_name!==!1?"none":"2px solid rgba(255,255,255,0.2)",background:j.operator_name!==!1?"#BEFF1D":"transparent",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,cursor:"pointer",transition:"all 0.2s"},children:j.operator_name!==!1&&e.jsx(W,{icon:"mdi:check",width:22,height:22,style:{color:"#000",fontWeight:"bold"}})}),e.jsx("label",{style:{fontSize:"var(--font-size-md)",color:"var(--bs-body-color)",fontWeight:"500",cursor:"pointer",flex:1},children:_("operators.name")})]}),e.jsxs("div",{className:"column-checkbox-item",onClick:c=>c.stopPropagation(),style:{display:"flex",alignItems:"center",gap:"12px",padding:"8px 16px",backgroundColor:"transparent",transition:"all 0.2s"},children:[e.jsx("div",{className:`custom-checkbox ${j.total_calls!==!1?"checked":""}`,onClick:()=>O("total_calls"),style:{width:"36px",height:"36px",borderRadius:"50%",border:j.total_calls!==!1?"none":"2px solid rgba(255,255,255,0.2)",background:j.total_calls!==!1?"#BEFF1D":"transparent",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,cursor:"pointer",transition:"all 0.2s"},children:j.total_calls!==!1&&e.jsx(W,{icon:"mdi:check",width:22,height:22,style:{color:"#000",fontWeight:"bold"}})}),e.jsx("label",{style:{fontSize:"var(--font-size-md)",color:"var(--bs-body-color)",fontWeight:"500",cursor:"pointer",flex:1},children:_("operators.totalCalls")})]}),N.map(c=>{const D=j[c.column_name]!==!1;return e.jsxs("div",{className:"column-checkbox-item",onClick:Y=>Y.stopPropagation(),style:{display:"flex",alignItems:"center",gap:"12px",padding:"8px 16px",backgroundColor:"transparent",transition:"all 0.2s"},children:[e.jsx("div",{className:`custom-checkbox ${D?"checked":""}`,onClick:()=>O(c.column_name),style:{width:"36px",height:"36px",borderRadius:"50%",border:D?"none":"2px solid rgba(255,255,255,0.2)",background:D?"#BEFF1D":"transparent",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,cursor:"pointer",transition:"all 0.2s"},children:D&&e.jsx(W,{icon:"mdi:check",width:22,height:22,style:{color:"#000",fontWeight:"bold"}})}),e.jsx("label",{style:{fontSize:"var(--font-size-md)",color:"var(--bs-body-color)",fontWeight:"500",cursor:"pointer",flex:1},children:$(c,_,A.language)})]},c.id)})]}),e.jsxs("div",{className:"columns-actions",children:[e.jsx("button",{className:"cancel-btn",onClick:Z,children:_("common.cancel")}),e.jsx("button",{className:"apply-btn",onClick:I,children:_("common.apply")})]})]})},Ae=({operator:u,activeFilters:S})=>{const{t:w,i18n:N}=te(),B={opening_score:10,discovery_score:25,presentation_score:30,objection_score:20,closing_score:15,total_score:100},V=r=>r>=80?"success":r>=60?"warning":"danger",A=(()=>{const r=["opening_score","discovery_score","presentation_score","objection_score","closing_score"];let b=0;return u.metrics.forEach(L=>{r.includes(L.column_name)&&(b+=parseFloat(L.value)||0)}),b.toFixed(0)})(),T=r=>{var b;return((b=S==null?void 0:S.columnVisibility)==null?void 0:b[r])!==!1};return e.jsx(X,{className:"operator-card mb-3",children:e.jsxs(X.Body,{children:[e.jsxs("div",{className:"operator-card-header",children:[e.jsxs("div",{className:"operator-card-main-info",children:[e.jsxs("div",{className:"d-flex align-items-center gap-2 mb-2",children:[e.jsx(W,{icon:"mdi:account",width:20,height:20}),e.jsx("span",{className:"operator-card-name",children:u.operator_name})]}),e.jsxs("div",{className:"operator-card-calls text-muted",children:[u.total_calls," ",w("dashboard.calls")]})]}),e.jsx("div",{className:"operator-card-score",children:e.jsxs(pe,{bg:V(parseFloat(A)),className:"operator-card-score-badge",children:[A,"%"]})})]}),e.jsx("hr",{className:"operator-card-divider"}),e.jsxs("div",{className:"operator-card-fields",children:[u.metrics.filter(r=>B[r.column_name]&&T(r.column_name)).map(r=>{const b=r.value;if(b==null||b==="-")return null;const j=B[r.column_name],H=parseFloat(b)/j*100;return e.jsxs("div",{className:"operator-card-field",children:[e.jsxs("span",{className:"operator-card-field-label",children:[$(r.column_name,N.language),":"]}),e.jsxs(pe,{bg:V(H),className:"operator-card-field-badge",children:[H.toFixed(0),"%"]})]},r.column_name)}),u.metrics.filter(r=>!B[r.column_name]&&r.column_name!=="total_score"&&T(r.column_name)).map(r=>{const b=r.value;return b==null||b==="-"?null:e.jsxs("div",{className:"operator-card-field",children:[e.jsxs("span",{className:"operator-card-field-label",children:[$(r.column_name,N.language),":"]}),e.jsx("span",{className:"operator-card-field-value",children:b})]},r.column_name)})]})]})})},Te=`
  .custom-pagination .btn-outline-primary {
    color: #BEFF1D !important;
    border-color: #BEFF1D !important;
    background-color: transparent !important;
  }
  .custom-pagination .btn-outline-primary:hover {
    background-color: rgba(190, 255, 29, 0.1) !important;
    border-color: #BEFF1D !important;
    color: #BEFF1D !important;
  }
  .custom-pagination .btn-outline-primary:disabled {
    color: rgba(190, 255, 29, 0.3) !important;
    border-color: rgba(190, 255, 29, 0.3) !important;
  }

  /* Grid.js container needs max-height and scroll */
  .gridjs-container {
    max-height: calc(100vh - 300px) !important;
    overflow-y: auto !important;
    overflow-x: auto !important;
  }

  /* Remove overflow from wrapper */
  .gridjs-wrapper {
    overflow: visible !important;
  }

  /* Remove all table borders */
  .gridjs-table {
    border: none !important;
    border-collapse: collapse !important;
    border-spacing: 0 !important;
  }

  .gridjs-table thead {
    border: none !important;
  }

  .gridjs-table thead tr {
    border: none !important;
  }

  .gridjs-table th {
    border: none !important;
    border-left: none !important;
    border-right: none !important;
  }

  /* Table body cells with glassmorphic design */
  .gridjs-table td {
    background: rgba(26, 31, 44, 0.6) !important;
    border: 1px solid rgba(255, 255, 255, 0.05) !important;
  }

  /* Header row - glassmorphic style with sticky, NO gaps between cells */
  .gridjs-table thead th {
    position: sticky !important;
    top: 0 !important;
    z-index: 20 !important;
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%) !important;
    backdrop-filter: blur(2.5px) !important;
    padding: 12px !important;
    border: 0 !important;
    border-width: 0 !important;
    border-style: none !important;
    outline: none !important;
    box-shadow: none !important;
    margin: 0 !important;
  }

  /* Single unified box-shadow for entire header row */
  .gridjs-table thead tr {
    box-shadow: -1px 1px 2px 0 #000 inset, 0 0 25px 0 rgba(0, 0, 0, 0.25) !important;
  }

  /* Gap below header */
  .gridjs-table thead tr th {
    border-bottom: 16px solid transparent !important;
  }

  /* First header cell - rounded left corners */
  .gridjs-table thead th:first-child {
    border-top-left-radius: 32.5px !important;
    border-bottom-left-radius: 32.5px !important;
  }

  /* Last header cell - rounded right corners */
  .gridjs-table thead th:last-child {
    border-top-right-radius: 32.5px !important;
    border-bottom-right-radius: 32.5px !important;
  }

  /* Table body rows */
  .gridjs-table tbody tr {
    background: transparent !important;
  }

  /* First row - top corners rounded */
  .gridjs-table tbody tr:first-child td:first-child {
    border-top-left-radius: 32.5px !important;
  }

  .gridjs-table tbody tr:first-child td:last-child {
    border-top-right-radius: 32.5px !important;
  }

  /* Last row - bottom corners rounded */
  .gridjs-table tbody tr:last-child td:first-child {
    border-bottom-left-radius: 32.5px !important;
  }

  .gridjs-table tbody tr:last-child td:last-child {
    border-bottom-right-radius: 32.5px !important;
  }

  /* Mobile Responsive Styles */
  @media (max-width: 768px) {
    /* Hide floating buttons on mobile - they'll interfere with cards */
    .refresh-button-glassmorphism,
    .filter-button-glassmorphism,
    .clear-filter-button-glassmorphism,
    .export-button-glassmorphism {
      top: 70px !important;
      width: 45px !important;
      height: 45px !important;
      padding: 0 !important;
      min-width: auto !important;
    }

    .refresh-button-glassmorphism {
      left: 16px !important;
    }

    .filter-button-glassmorphism {
      left: 70px !important;
      font-size: 0 !important; /* Hide text on mobile */
    }

    .filter-button-glassmorphism svg {
      margin: 0 !important;
    }

    .clear-filter-button-glassmorphism {
      right: 70px !important;
    }

    .export-button-glassmorphism {
      right: 16px !important;
    }

    /* Hide Grid table on mobile */
    .gridjs-wrapper {
      display: none !important;
    }

    /* Adjust pagination for mobile */
    .custom-pagination {
      flex-direction: column !important;
      gap: 12px;
      font-size: 0.85rem;
    }

    /* Card header margin */
    .card-header {
      margin-top: 60px !important;
    }
  }
`,Fe=()=>{const{t:u,i18n:S}=te(),[w,N]=_e(),B=je(),V=m.useRef(null),{timeFilter:_,dateRange:A,clearTimeFilter:T}=Ve(),[r,b]=m.useState([]),[j,L]=m.useState([]),[H,O]=m.useState(!0),[s,I]=m.useState(null),[Z,M]=m.useState(!1),[c,D]=m.useState(null),[Y,me]=m.useState(typeof window<"u"?window.innerWidth<=768:!1),K=w.get("search")||"",G=w.get("hidden_columns")||"",ue=o=>{const t=new Date,d=new Date(t.getFullYear(),t.getMonth(),t.getDate());switch(o){case"today":return{start:d,end:t};case"yesterday":const l=new Date(d);l.setDate(l.getDate()-1);const p=new Date(d);return{start:l,end:p};case"this_week":const g=new Date(t);return g.setDate(g.getDate()-7),{start:g,end:t};case"last_week":const i=new Date(t);i.setDate(i.getDate()-7);const y=new Date(i);return y.setDate(y.getDate()-7),{start:y,end:i};case"this_month":const f=new Date(t);return f.setDate(f.getDate()-30),{start:f,end:t};case"last_month":const h=new Date(t);h.setDate(h.getDate()-30);const a=new Date(h);return a.setDate(a.getDate()-30),{start:a,end:h};case"this_year":const n=new Date(t);return n.setDate(n.getDate()-365),{start:n,end:t};case"all_time":default:return null}},ge=async()=>{try{const o=await Se();L(o)}catch(o){console.error("Error fetching columns:",o)}},oe=async()=>{var o;try{O(!0);const t={};if(_&&_!=="all_time")if(_==="custom"&&A)t.start_date=A.startDate,t.end_date=A.endDate,console.log("🔍 Fetching with custom dates:",t.start_date,"-",t.end_date);else{const g=ue(_);g&&(t.start_date=Math.floor(g.start.getTime()/1e3),t.end_date=Math.floor(g.end.getTime()/1e3),console.log("🔍 Fetching with quick filter dates:",t.start_date,"-",t.end_date))}const d=w.get("sort_by"),l=w.get("sort_order");d&&(t.sort_by=d,t.sort_order=l||"desc",console.log("🔄 Sorting by:",d,l)),console.log("📊 Fetching operators analytics with params:",t);const p=await Ne(t);console.log("📊 Received operators data:",p),console.log("   data.operators:",p.operators),console.log("   data.operators.length:",(o=p.operators)==null?void 0:o.length),b(p.operators||[])}catch(t){console.error("Error fetching operators analytics:",t)}finally{O(!1)}};m.useEffect(()=>{if(r.length>0&&G){const o=G.split(",").filter(Boolean),t={};t.operator_name=!0,t.total_calls=!0,r[0].metrics&&r[0].metrics.forEach(d=>{t[d.column_name]=!0}),o.forEach(d=>{t[d]=!1}),I({columnVisibility:t})}},[r,G]),m.useEffect(()=>{ge()},[]),m.useEffect(()=>{const o=()=>{me(window.innerWidth<=768)};return window.addEventListener("resize",o),()=>window.removeEventListener("resize",o)},[]),m.useEffect(()=>{oe()},[w]);const he=m.useCallback(()=>{I(null),localStorage.removeItem("xanavi_global_time_filter"),localStorage.removeItem("xanavi_global_date_range"),N({})},[N]),be=o=>{D(o.currentTarget),M(!Z)},fe=o=>{I(l=>({...l,...o}));const t=Object.entries(o.columnVisibility||{}).filter(([l,p])=>!p).map(([l,p])=>l).join(","),d=new URLSearchParams(w);t?d.set("hidden_columns",t):d.delete("hidden_columns"),N(d)},xe=async()=>{var o,t;try{const d=await ke(()=>import("./xlsx-B6sNpj_1.js"),[]),l=[],p=((o=s==null?void 0:s.columnVisibility)==null?void 0:o.operator_name)!==!1;p&&l.push("Operator");const g=((t=s==null?void 0:s.columnVisibility)==null?void 0:t.total_calls)!==!1;g&&l.push("Total Calls"),r.length>0&&r[0].metrics&&r[0].metrics.forEach(a=>{var C;((C=s==null?void 0:s.columnVisibility)==null?void 0:C[a.column_name])!==!1&&l.push($(a,u,S.language))});const i=[l];r.forEach(a=>{const n=[];p&&n.push(a.operator_name),g&&n.push(a.total_calls),a.metrics.forEach(C=>{var E;((E=s==null?void 0:s.columnVisibility)==null?void 0:E[C.column_name])!==!1&&n.push(C.value)}),i.push(n)});const y=d.utils.book_new(),f=d.utils.aoa_to_sheet(i),h=l.map((a,n)=>n===0?{wch:25}:n===1?{wch:12}:{wch:20});f["!cols"]=h,d.utils.book_append_sheet(y,f,"Operators"),d.writeFile(y,`operators_export_${new Date().toISOString().split("T")[0]}.xlsx`)}catch(d){console.error("Error exporting operators:",d),alert("Failed to export operators. Please try again.")}},F=m.useMemo(()=>{if(!K.trim())return r;const o=K.toLowerCase();return r.filter(t=>t.operator_name.toLowerCase().includes(o))},[r,K]),re=m.useCallback(o=>{const t=new URLSearchParams;t.set("view","calls"),t.set("operator_id",o.operator_id),_&&_!=="all_time"&&t.set("time_filter",_),B(`/calls?${t.toString()}`)},[B,_]);m.useEffect(()=>{const o=V.current;if(!o||r.length===0)return;const t=d=>{var a;const l=d.target.closest("tr");if(!l||l.querySelector("th"))return;const p=l.parentElement;if(!p||p.tagName!=="TBODY")return;const g=l.querySelectorAll("td");if(g.length===0)return;if(!(((a=s==null?void 0:s.columnVisibility)==null?void 0:a.operator_name)!==!1)){console.warn("Cannot navigate to calls: operator name column is hidden");return}const f=g[0].textContent.trim(),h=F.find(n=>n.operator_name===f);h?re(h):console.error("Could not find operator:",f)};return o.addEventListener("click",t),()=>{o.removeEventListener("click",t)}},[r,F,re,s]);const se=m.useCallback(()=>{var p,g;if(r.length===0)return[];const o=[];((p=s==null?void 0:s.columnVisibility)==null?void 0:p.operator_name)!==!1&&o.push({name:u("operators.name")||"Operator",width:"180px",formatter:i=>J("div",{className:"cell-truncate",title:i,style:"font-weight: 600; color: #495057;"},i)}),((g=s==null?void 0:s.columnVisibility)==null?void 0:g.total_calls)!==!1&&o.push({name:u("operators.totalCalls")||"Total Calls",width:"120px",formatter:i=>{const y=i>=1e3?ee(i):i;return J("div",{className:"text-center",style:"font-weight: 500;"},y)}});const l=[];return r.length>0&&r[0].metrics&&r[0].metrics.forEach(i=>{var f;if(((f=s==null?void 0:s.columnVisibility)==null?void 0:f[i.column_name])!==!1){const h=S.language||"en";let a=i.summary_en;h.startsWith("ru")?a=i.summary_ru||i.summary_en:h.startsWith("uz")&&(a=i.summary_uz||i.summary_en),l.push({title:$(i,u,S.language),summary:a}),o.push({name:$(i,u,S.language),width:"150px",formatter:n=>{let C=n,x={};const E=o.find(k=>k.column_name===i.column_name);if(typeof n=="number"){if(E&&E.number_format){const k=E.number_format;k==="plain"&&Math.abs(n)>=1e3?C=ee(n):C=Le(n,k)}else Math.abs(n)>=1e3?C=ee(n):C=n.toFixed(1);x={fontWeight:"600",color:"#28a745"}}else if(typeof n=="string"&&n.includes("%")){const k=parseInt(n);x={fontWeight:"600",color:k>=80?"#28a745":k>=50?"#ffc107":"#dc3545"}}return J("div",{className:"cell-truncate",title:C,style:Object.entries(x).map(([k,v])=>`${k}: ${v}`).join("; ")},C)}})}}),o.metricSummaries=l,o},[r,s,u,S.language]),ae=m.useCallback(o=>{var g,i;const t=[],d={opening_score:10,discovery_score:25,presentation_score:30,objection_score:20,closing_score:15,total_score:100};return((g=s==null?void 0:s.columnVisibility)==null?void 0:g.operator_name)!==!1&&t.push(o.operator_name),((i=s==null?void 0:s.columnVisibility)==null?void 0:i.total_calls)!==!1&&t.push(o.total_calls),o.metrics.forEach(y=>{var h;if(((h=s==null?void 0:s.columnVisibility)==null?void 0:h[y.column_name])!==!1){let a=y.value;const n=d[y.column_name];if(n)a!=null&&a!=="-"&&(a=`${(parseFloat(a)/n*100).toFixed(0)}% (${parseFloat(a).toFixed(0)}/${n})`);else if(y.column_name==="total_score"){const C=["opening_score","discovery_score","presentation_score","objection_score","closing_score"];let x=0;o.metrics.forEach(v=>{C.includes(v.column_name)&&(x+=parseFloat(v.value)||0)}),a=x;const E=100;a=`${(x/E*100).toFixed(0)}% (${x.toFixed(0)}/${E})`}t.push(a)}}),t},[s]),Q=m.useMemo(()=>{console.log("🔄 Computing gridData from operators:",F),console.log("   operatorsData.length:",r.length),console.log("   filteredOperators.length:",F.length);const o=F.map(ae);return console.log("   gridData result:",o),o},[F,ae,r]),z=m.useMemo(()=>se(),[se]),ne=m.useCallback(o=>{var d;if(console.log(`📍 getColumnName(${o})`),o===0)return"operator_name";if(o===1)return"total_calls";const t=r.length>0&&r[0].metrics?r[0].metrics.filter(l=>{var p;return((p=s==null?void 0:s.columnVisibility)==null?void 0:p[l.column_name])!==!1}):[];if(console.log("   Visible metrics:",t.map(l=>l.column_name)),o>=2&&o<2+t.length){const l=o-2,p=((d=t[l])==null?void 0:d.column_name)||"total_calls";return console.log(`   → Metric column [${l}]: "${p}"`),p}return console.log('   → Fallback: "total_calls"'),"total_calls"},[r,s]);return m.useEffect(()=>{let o=[],t=0;const d=5,l=()=>{var f,h;t++;const g=(f=V.current)==null?void 0:f.querySelector("table");if(!g){t<d&&setTimeout(l,200);return}const i=g.querySelectorAll("thead th");if(console.log("🔍 Sorting/Tooltip Debug:",{totalHeaders:i.length,headerTexts:Array.from(i).map(a=>a.textContent),summaries:((h=z.metricSummaries)==null?void 0:h.length)||0,attempts:t}),g.querySelectorAll("tbody tr").length===0&&t<d){console.log("⏳ No data rows yet, retrying..."),setTimeout(l,200);return}if(i.length===0&&t<d){console.log("⏳ No headers yet, retrying..."),setTimeout(l,200);return}i.forEach((a,n)=>{a.style.cursor="pointer",a.style.userSelect="none";const C=w.get("sort_by"),x=w.get("sort_order")||"desc",E=ne(n),k=a.querySelector(".sort-icon");k&&k.remove();const v=document.createElementNS("http://www.w3.org/2000/svg","svg");v.setAttribute("class","sort-icon"),v.setAttribute("width","9"),v.setAttribute("height","15"),v.setAttribute("viewBox","0 0 9 15"),v.setAttribute("fill","none"),v.style.marginLeft="0px",v.style.display="inline-block",v.style.verticalAlign="middle",v.style.flexShrink="0";const P=document.createElementNS("http://www.w3.org/2000/svg","path");P.setAttribute("d","M0.756964 8.70573H8.24304C8.91615 8.70573 9.25271 9.68161 8.77776 10.2506L5.03472 14.7344C4.73905 15.0885 4.26095 15.0885 3.96843 14.7344L0.222245 10.2506C-0.252712 9.68161 0.0838466 8.70573 0.756964 8.70573Z");const q=document.createElementNS("http://www.w3.org/2000/svg","path");q.setAttribute("d","M8.77776 4.74943L5.03472 0.265637C4.73905 -0.0885456 4.26095 -0.0885456 3.96843 0.265637L0.222245 4.74943C-0.252712 5.31839 0.0838466 6.29427 0.756964 6.29427H8.24304C8.91615 6.29427 9.25271 5.31839 8.77776 4.74943Z"),C===E?x==="asc"?(q.setAttribute("fill","#BEFF1D"),P.setAttribute("fill","rgba(255, 255, 255, 0.3)")):(q.setAttribute("fill","rgba(255, 255, 255, 0.3)"),P.setAttribute("fill","#BEFF1D")):(q.setAttribute("fill","rgba(255, 255, 255, 0.3)"),P.setAttribute("fill","rgba(255, 255, 255, 0.3)")),v.appendChild(q),v.appendChild(P),a.appendChild(v);const le=a._sortClickHandler;le&&a.removeEventListener("click",le);const ie=ye=>{console.log(`🖱️ CLICK detected on column ${n}`,ye.target);const U=ne(n);console.log(`🔄 Sorting column ${n}: "${U}"`);const ce=new URLSearchParams(window.location.search),Ce=ce.get("sort_by"),we=ce.get("sort_order")||"desc",R=new URLSearchParams(window.location.search);Ce===U?we==="desc"?(console.log("  ↑ Switching to ASC"),R.set("sort_by",U),R.set("sort_order","asc")):(console.log("  ✕ Removing sort"),R.delete("sort_by"),R.delete("sort_order")):(console.log("  ↓ Starting with DESC"),R.set("sort_by",U),R.set("sort_order","desc")),N(R)};a._sortClickHandler=ie,a.addEventListener("click",ie)}),z.metricSummaries&&(z.metricSummaries.forEach((n,C)=>{const x=i[2+C];if(x&&n.summary)if(o.find(k=>k._element===x))x.setAttribute("title",n.summary);else{x.setAttribute("data-bs-toggle","tooltip"),x.setAttribute("data-bs-placement","top"),x.setAttribute("title",n.summary),x.style.borderBottom="1px dotted #999";const k=new De(x,{trigger:"hover focus",delay:{show:200,hide:100}});o.push(k)}}),console.log("✅ Initialized",o.length,"tooltips")),console.log("✅ Attached sort handlers to",i.length,"column headers")},p=setTimeout(l,300);return()=>{var i;clearTimeout(p),o.forEach(y=>y.dispose());const g=(i=V.current)==null?void 0:i.querySelector("table");g&&g.querySelectorAll("thead th").forEach(f=>{const h=f._sortClickHandler;h&&(f.removeEventListener("click",h),delete f._sortClickHandler)})}},[Q,z]),H?e.jsx(X,{children:e.jsx(de,{children:e.jsxs("div",{className:"text-center py-4",children:[e.jsx("div",{className:"spinner-border text-primary",role:"status",children:e.jsx("span",{className:"visually-hidden",children:u("common.loading")||"Loading..."})}),e.jsx("p",{className:"mt-2 text-muted",children:u("operators.loading")||"Loading operators..."})]})})}):e.jsxs(e.Fragment,{children:[e.jsx("style",{children:Te}),e.jsx("button",{className:"refresh-button-glassmorphism",onClick:()=>oe(),title:u("common.refresh")||"Refresh",style:{position:"fixed",top:"85px",left:"170px",zIndex:1040,width:"65px",height:"65px",borderRadius:"50%",background:"linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%)",border:"1px solid rgba(255, 255, 255, 0.08)",color:"rgba(255, 255, 255, 0.8)",display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",backdropFilter:"blur(7.5px)",WebkitBackdropFilter:"blur(7.5px)",boxShadow:"-1px 1px 2px 0 #283044 inset, 0 4px 40px 0 rgba(0, 0, 0, 0.25)"},children:e.jsx("svg",{xmlns:"http://www.w3.org/2000/svg",width:"25",height:"26",viewBox:"0 0 25 26",fill:"none",children:e.jsx("path",{d:"M23.4466 16.45C21.9815 21.1155 17.623 24.5 12.4733 24.5C7.3236 24.5 2.9651 21.1155 1.5 16.45V23.35M23.4466 2.65V9.55C21.9815 4.88445 17.623 1.5 12.4733 1.5C7.3236 1.5 2.9651 4.88445 1.5 9.55",stroke:"white",strokeWidth:"3",strokeLinecap:"round",strokeLinejoin:"round"})})}),e.jsxs("button",{className:"filter-button-glassmorphism",onClick:be,title:u("common.filter")||"Filter",style:{position:"fixed",top:"85px",left:"250px",zIndex:1040,height:"65px",minWidth:"160px",padding:"0 24px",borderRadius:"50px",background:"linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%)",border:"1px solid rgba(255, 255, 255, 0.08)",color:"#787B84",display:"flex",alignItems:"center",justifyContent:"center",gap:"12px",cursor:"pointer",backdropFilter:"blur(7.5px)",WebkitBackdropFilter:"blur(7.5px)",boxShadow:"-1px 1px 2px 0 #283044 inset, 0 4px 40px 0 rgba(0, 0, 0, 0.25)",fontSize:"16px",fontWeight:"600"},children:[e.jsx("svg",{xmlns:"http://www.w3.org/2000/svg",width:"31",height:"16",viewBox:"0 0 31 16",fill:"none",children:e.jsx("path",{fillRule:"evenodd",clipRule:"evenodd",d:"M0 1.37778C0 1.01237 0.181448 0.661925 0.504427 0.403542C0.827406 0.145159 1.26546 0 1.72222 0H29.2778C29.7345 0 30.1726 0.145159 30.4956 0.403542C30.8186 0.661925 31 1.01237 31 1.37778C31 1.74319 30.8186 2.09363 30.4956 2.35201C30.1726 2.6104 29.7345 2.75556 29.2778 2.75556H1.72222C1.26546 2.75556 0.827406 2.6104 0.504427 2.35201C0.181448 2.09363 0 1.74319 0 1.37778ZM3.44444 7.57778C3.44444 7.21237 3.62589 6.86193 3.94887 6.60354C4.27185 6.34516 4.7099 6.2 5.16667 6.2H25.8333C26.2901 6.2 26.7281 6.34516 27.0511 6.60354C27.3741 6.86193 27.5556 7.21237 27.5556 7.57778C27.5556 7.94319 27.3741 8.29363 27.0511 8.55201C26.7281 8.8104 26.2901 8.95556 25.8333 8.95556H5.16667C4.7099 8.95556 4.27185 8.8104 3.94887 8.55201C3.62589 8.29363 3.44444 7.94319 3.44444 7.57778ZM8.61111 13.7778C8.61111 13.4124 8.79256 13.0619 9.11554 12.8035C9.43852 12.5452 9.87657 12.4 10.3333 12.4H20.6667C21.1234 12.4 21.5615 12.5452 21.8845 12.8035C22.2074 13.0619 22.3889 13.4124 22.3889 13.7778C22.3889 14.1432 22.2074 14.4936 21.8845 14.752C21.5615 15.0104 21.1234 15.1556 20.6667 15.1556H10.3333C9.87657 15.1556 9.43852 15.0104 9.11554 14.752C8.79256 14.4936 8.61111 14.1432 8.61111 13.7778Z",fill:"#787B84"})}),e.jsx("span",{children:u("common.filter")||"ФИЛЬТР"}),e.jsx("svg",{width:"12",height:"8",viewBox:"0 0 12 8",fill:"none",children:e.jsx("path",{d:"M1 1.5L6 6.5L11 1.5",stroke:"#787B84",strokeWidth:"2",strokeLinecap:"round",strokeLinejoin:"round"})})]}),(()=>{const o=Array.from(w.keys());return o.length>0&&!(o.length===1&&o[0]==="page"&&w.get("page")==="1")})()&&e.jsx("button",{className:"clear-filter-button-glassmorphism",onClick:he,title:u("filters.clearFilters")||"Clear filters",style:{position:"fixed",top:"85px",right:"200px",zIndex:1040,width:"65px",height:"65px",borderRadius:"50%",background:"linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%)",border:"1px solid rgba(255, 255, 255, 0.08)",color:"rgba(255, 255, 255, 0.8)",display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",backdropFilter:"blur(7.5px)",WebkitBackdropFilter:"blur(7.5px)",boxShadow:"-1px 1px 2px 0 #283044 inset, 0 4px 40px 0 rgba(0, 0, 0, 0.25)"},children:e.jsx("svg",{xmlns:"http://www.w3.org/2000/svg",width:"22",height:"24",viewBox:"0 0 22 24",fill:"none",children:e.jsx("path",{d:"M20.2618 3.57562C20.5779 3.57562 20.8811 3.70119 21.1046 3.92471C21.3281 4.14823 21.4537 4.45138 21.4537 4.76749C21.4537 5.08359 21.3281 5.38675 21.1046 5.61027C20.8811 5.83379 20.5779 5.95936 20.2618 5.95936H19.07L19.0664 6.04398L17.9544 21.6229C17.9116 22.2243 17.6424 22.7872 17.2012 23.1981C16.76 23.609 16.1795 23.8375 15.5766 23.8374H5.87593C5.27301 23.8375 4.69248 23.609 4.25127 23.1981C3.81006 22.7872 3.54095 22.2243 3.49814 21.6229L2.38613 6.04517L2.38374 5.95936H1.19187C0.875768 5.95936 0.57261 5.83379 0.349091 5.61027C0.125572 5.38675 0 5.08359 0 4.76749C0 4.45138 0.125572 4.14823 0.349091 3.92471C0.57261 3.70119 0.875768 3.57562 1.19187 3.57562H20.2618ZM13.1106 0C13.4267 0 13.7299 0.125572 13.9534 0.349091C14.1769 0.57261 14.3025 0.875768 14.3025 1.19187C14.3025 1.50798 14.1769 1.81113 13.9534 2.03465C13.7299 2.25817 13.4267 2.38374 13.1106 2.38374H8.3431C8.027 2.38374 7.72384 2.25817 7.50032 2.03465C7.2768 1.81113 7.15123 1.50798 7.15123 1.19187C7.15123 0.875768 7.2768 0.57261 7.50032 0.349091C7.72384 0.125572 8.027 0 8.3431 0H13.1106Z",fill:"white"})})}),e.jsx("button",{className:"export-button-glassmorphism",onClick:xe,title:u("common.export"),style:{position:"fixed",top:"85px",right:"120px",zIndex:1040,width:"65px",height:"65px",borderRadius:"50%",background:"linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%)",border:"1px solid rgba(255, 255, 255, 0.08)",color:"rgba(255, 255, 255, 0.8)",display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",backdropFilter:"blur(7.5px)",WebkitBackdropFilter:"blur(7.5px)",boxShadow:"-1px 1px 2px 0 #283044 inset, 0 4px 40px 0 rgba(0, 0, 0, 0.25)"},children:e.jsxs("svg",{width:"24",height:"24",viewBox:"71 63 18 26",fill:"none",xmlns:"http://www.w3.org/2000/svg",children:[e.jsx("path",{d:"M71 87.1914C71 86.8267 71.145 86.477 71.403 86.2191C71.661 85.9613 72.011 85.8164 72.3759 85.8164H87.969C88.3339 85.8164 88.6838 85.9613 88.9418 86.2191C89.1999 86.477 89.3448 86.8267 89.3448 87.1914C89.3448 87.5561 89.1999 87.9058 88.9418 88.1637C88.6838 88.4215 88.3339 88.5664 87.969 88.5664H72.3759C72.011 88.5664 71.661 88.4215 71.403 88.1637C71.145 87.9058 71 87.5561 71 87.1914Z",fill:"white"}),e.jsx("path",{d:"M73.2729 77.3453C73.1377 77.2194 73.0293 77.0676 72.9541 76.8989C72.8789 76.7303 72.8384 76.5482 72.8352 76.3636C72.8319 76.1789 72.8659 75.9956 72.9351 75.8243C73.0043 75.6531 73.1073 75.4976 73.2379 75.367C73.3686 75.2365 73.5242 75.1335 73.6955 75.0644C73.8669 74.9952 74.0504 74.9613 74.2351 74.9645C74.4198 74.9678 74.602 75.0082 74.7708 75.0833C74.9396 75.1585 75.0915 75.2668 75.2174 75.4019L79.29 79.4719V65.3736C79.29 65.0089 79.4349 64.6592 79.6929 64.4013C79.951 64.1435 80.3009 63.9986 80.6658 63.9986C81.0307 63.9986 81.3807 64.1435 81.6387 64.4013C81.8967 64.6592 82.0417 65.0089 82.0417 65.3736V79.4719L86.1142 75.4019C86.2402 75.2668 86.3921 75.1585 86.5609 75.0833C86.7296 75.0082 86.9118 74.9678 87.0966 74.9645C87.2813 74.9613 87.4648 74.9952 87.6361 75.0644C87.8074 75.1335 87.9631 75.2365 88.0937 75.367C88.2244 75.4976 88.3274 75.6531 88.3966 75.8243C88.4658 75.9956 88.4997 76.1789 88.4965 76.3636C88.4932 76.5482 88.4528 76.7303 88.3776 76.8989C88.3024 77.0676 88.194 77.2194 88.0588 77.3453L81.6381 83.7619C81.3801 84.0194 81.0304 84.1641 80.6658 84.1641C80.3012 84.1641 79.9515 84.0194 79.6936 83.7619L73.2729 77.3453Z",fill:"white"})]})}),e.jsxs(X,{style:{marginTop:"60px",marginBottom:"0",background:"transparent",border:"none",boxShadow:"none"},children:[e.jsx(Ee,{style:{background:"transparent",border:"none",padding:"0",marginBottom:"0",marginTop:"80px"},children:e.jsxs("p",{className:"text-muted mb-0",children:[u("operators.total"),": ",r.length," ",u("operators.operators")]})}),e.jsxs(de,{ref:V,style:{background:"transparent",padding:"0",marginBottom:"0"},children:[console.log("🎨 Operators render check:",{operatorsDataLength:r.length,gridDataLength:Q.length,gridColumnsLength:z.length}),r.length>0?e.jsx(e.Fragment,{children:Y?e.jsx("div",{className:"operators-mobile-view",style:{marginBottom:"0",paddingBottom:"0"},children:F.map(o=>e.jsx(Ae,{operator:o,activeFilters:s},o.operator_name))}):e.jsx("div",{style:{marginBottom:"0",paddingBottom:"0"},children:e.jsx(ve,{columns:z,data:Q,pagination:!1,search:!1,sort:!1,fixedHeader:!1,className:{table:"table table-hover"}},`${S.language}-${r.length}-${G}`)})}):e.jsx("div",{className:"text-center py-4",children:e.jsx("p",{className:"text-muted",children:u("operators.noData")||"No operators data available"})})]})]}),e.jsx(Be,{show:Z,onClose:()=>M(!1),anchorEl:c,columns:r.length>0&&r[0].metrics?r[0].metrics:[],onApplyFilter:fe,initialColumnVisibility:s==null?void 0:s.columnVisibility}),e.jsx("style",{children:`
        .gridjs-table tbody tr {
          cursor: pointer;
          transition: background-color 0.2s ease;
        }
        .gridjs-table tbody tr:hover {
          background-color: rgba(0, 123, 255, 0.05);
        }
        .gridjs-table td {
          padding: 4px 10px !important;
          text-align: left !important;
          vertical-align: middle !important;
          height: 38px !important;
          max-height: 38px !important;
        }
        .gridjs-table th {
          padding: 6px 10px !important;
          text-align: left !important;
        }
        .gridjs-table .text-center {
          text-align: center !important;
        }
        .cell-truncate {
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
          text-overflow: ellipsis;
          line-height: 1.4em;
          max-height: 2.8em;
          word-break: break-word;
        }
      `})]})},Ze=()=>e.jsx(Fe,{});export{Ze as default};
