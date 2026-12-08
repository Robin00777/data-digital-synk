"""
Lead dashboard - run:  python dashboard.py   then open http://localhost:8000

Shows every school / coaching lead in ONE row: name, email, phone, city, mail status,
sent time, lead status and remarks. Remarks/status are saved in remarks.json.
"""
import csv
import json
import os
import sys
import threading
import webbrowser
from datetime import date, datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from openpyxl import load_workbook

import send_emails as se

HERE = os.path.dirname(os.path.abspath(__file__))
LEADS = os.path.join(HERE, "leads.xlsx")
REMARKS = os.path.join(HERE, "remarks.json")
BOUNCED = os.path.join(HERE, "bounced.json")
PORT = int(os.environ.get("DASH_PORT", 8000))
LOCK = threading.Lock()

_leads_cache = {"mtime": None, "rows": []}


def load_json(path, default):
    try:
        return json.load(open(path, encoding="utf-8"))
    except Exception:
        return default


def lead_key(r):
    email = str(r.get("Email") or "").split(",")[0].strip().lower()
    return email or f"{r.get('Name')}|{r.get('City')}".lower()


def leads():
    m = os.path.getmtime(LEADS)
    if _leads_cache["mtime"] != m:
        ws = load_workbook(LEADS, read_only=True)["All Businesses"]
        it = ws.iter_rows(values_only=True)
        head = next(it)
        rows = [dict(zip(head, r)) for r in it]
        _leads_cache.update(mtime=m, rows=rows)
    return _leads_cache["rows"]


def sent_map():
    out = {}
    path = se.SENT_LOG
    if os.path.exists(path):
        for r in csv.DictReader(open(path, encoding="utf-8")):
            out[r["email"].lower()] = r["time"]
    return out


def build_data():
    sent = sent_map()
    bounced = set(load_json(BOUNCED, []))
    unsub = se.unsubscribed()
    remarks = load_json(REMARKS, {})
    today = date.today().isoformat()
    rows, seen = [], set()
    for r in leads():
        rank = se.edu_rank(r)
        key = lead_key(r)
        if key in seen:
            continue
        seen.add(key)
        email = str(r.get("Email") or "").split(",")[0].strip().lower()
        if email in bounced:
            ms = "Bounced"
        elif email in unsub:
            ms = "Unsubscribed"
        elif email in sent:
            ms = "Sent"
        elif email and se.should_skip(email, r):
            ms = "Skipped"
        elif email:
            ms = "Pending"
        else:
            ms = "No email"
        rk = remarks.get(key, {})
        rows.append({
            "key": key,
            "name": r.get("Name") or "",
            "type": ["School", "Coaching/College", "Other"][rank],
            "category": r.get("Category") or "",
            "city": r.get("City") or "",
            "email": email,
            "phone": str(r.get("Phone") or "").split(";")[0].strip(),
            "website": r.get("Website") or "",
            "maps": r.get("Maps Link") or "",
            "mail": ms,
            "sent_at": sent.get(email, ""),
            "status": rk.get("status", ""),
            "remark": rk.get("remark", ""),
            "updated": rk.get("updated", ""),
        })
    return {"rows": rows, "today": today, "generated": datetime.now().strftime("%d %b %Y, %I:%M %p")}


def save_remark(body):
    with LOCK:
        data = load_json(REMARKS, {})
        k = body["key"]
        cur = data.get(k, {})
        if "status" in body:
            cur["status"] = body["status"]
        if "remark" in body:
            cur["remark"] = body["remark"]
        cur["updated"] = datetime.now().strftime("%Y-%m-%d %H:%M")
        data[k] = cur
        tmp = REMARKS + ".tmp"
        json.dump(data, open(tmp, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        os.replace(tmp, REMARKS)
    return cur


def refresh_bounces():
    se.load_env()
    b = sorted(se.bounced_emails())
    json.dump(b, open(BOUNCED, "w", encoding="utf-8"))
    return b


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def send(self, code, body, ctype="application/json"):
        data = body if isinstance(body, bytes) else json.dumps(body, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype + "; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path == "/" or self.path.startswith("/?"):
            self.send(200, PAGE.encode("utf-8"), "text/html")
        elif self.path.startswith("/api/data"):
            self.send(200, build_data())
        else:
            self.send(404, {"error": "not found"})

    def do_POST(self):
        n = int(self.headers.get("Content-Length", 0))
        body = json.loads(self.rfile.read(n) or b"{}")
        try:
            if self.path == "/api/remark":
                self.send(200, save_remark(body))
            elif self.path == "/api/refresh-bounces":
                self.send(200, {"bounced": len(refresh_bounces())})
            else:
                self.send(404, {"error": "not found"})
        except Exception as e:
            self.send(500, {"error": str(e)})


PAGE = r"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>DigitalSynk - Lead Dashboard</title>
<style>
:root{--bg:#f5f6f8;--card:#fff;--ink:#1d2433;--muted:#6b7385;--line:#e4e7ee;--brand:#2453d6;
--green:#15803d;--greenbg:#e7f6ec;--amber:#a15c00;--amberbg:#fff3dc;--red:#b42318;--redbg:#fdecea;--grey:#eef0f4}
*{box-sizing:border-box}body{margin:0;font:14px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:var(--bg);color:var(--ink)}
header{background:var(--card);border-bottom:1px solid var(--line);padding:14px 24px;display:flex;align-items:center;gap:16px;position:sticky;top:0;z-index:5}
header h1{font-size:18px;margin:0}header .sub{color:var(--muted);font-size:12px}
header .sp{flex:1}button{font:inherit;border:1px solid var(--line);background:#fff;border-radius:8px;padding:7px 12px;cursor:pointer}
button:hover{border-color:var(--brand);color:var(--brand)}button.primary{background:var(--brand);color:#fff;border-color:var(--brand)}
main{padding:20px 24px;max-width:1600px;margin:auto}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-bottom:18px}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px 16px;cursor:pointer}
.card:hover{border-color:var(--brand)}.card .n{font-size:26px;font-weight:700;font-variant-numeric:tabular-nums}
.card .l{color:var(--muted);font-size:12px;text-transform:uppercase;letter-spacing:.04em}
.bar{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px;align-items:center}
.bar input,.bar select{font:inherit;padding:7px 10px;border:1px solid var(--line);border-radius:8px;background:#fff}
.bar input[type=search]{min-width:260px;flex:1}.count{color:var(--muted);margin-left:auto}
.tw{background:var(--card);border:1px solid var(--line);border-radius:12px;overflow:auto;max-height:calc(100vh - 290px)}
table{border-collapse:collapse;width:100%;min-width:1250px}
th{position:sticky;top:0;background:#fafbfc;text-align:left;font-size:12px;color:var(--muted);font-weight:600;padding:9px 10px;border-bottom:1px solid var(--line);white-space:nowrap;cursor:pointer;user-select:none}
td{padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}
tr:hover td{background:#fbfcff}
.name{font-weight:600;max-width:260px}.name small{display:block;color:var(--muted);font-weight:400}
a{color:var(--brand);text-decoration:none}a:hover{text-decoration:underline}
.phone{white-space:nowrap;font-variant-numeric:tabular-nums}.wa{margin-left:6px;font-size:12px;color:var(--green)}
.pill{display:inline-block;padding:2px 9px;border-radius:99px;font-size:12px;font-weight:600;white-space:nowrap}
.Sent{background:var(--greenbg);color:var(--green)}.Pending{background:var(--amberbg);color:var(--amber)}
.Bounced,.Unsubscribed{background:var(--redbg);color:var(--red)}.No.email,.Skipped,.none{background:var(--grey);color:var(--muted)}
td select{font:inherit;font-size:13px;padding:4px 6px;border:1px solid var(--line);border-radius:6px;background:#fff}
td textarea{font:inherit;font-size:13px;width:240px;min-height:34px;padding:5px 7px;border:1px solid var(--line);border-radius:6px;resize:vertical}
td textarea:focus{outline:2px solid #c9d6fb;border-color:var(--brand)}
.saved{color:var(--green);font-size:11px}.muted{color:var(--muted);font-size:12px}
.pager{display:flex;gap:8px;align-items:center;justify-content:flex-end;padding:10px 0}
</style></head><body>
<header><div><h1>DigitalSynk · Lead Dashboard</h1><div class="sub" id="gen"></div></div><div class="sp"></div>
<button id="bounceBtn" title="Check info@ inbox for bounced mails">Check bounces</button>
<button id="exportBtn">Export CSV</button><button class="primary" id="reloadBtn">Refresh</button></header>
<main>
<div class="cards" id="cards"></div>
<div class="bar">
<input type="search" id="q" placeholder="Search name, email, phone, remark...">
<select id="fType"><option value="edu">Schools + Coaching</option><option value="School">Schools only</option><option value="Coaching/College">Coaching/College only</option><option value="all">All businesses</option></select>
<select id="fCity"><option value="">All cities</option></select>
<select id="fMail"><option value="">Any mail status</option><option>Sent</option><option>Pending</option><option>Bounced</option><option>Unsubscribed</option><option>No email</option><option>Skipped</option></select>
<select id="fStatus"><option value="">Any lead status</option></select>
<label class="muted"><input type="checkbox" id="fPhone"> has phone</label>
<span class="count" id="count"></span></div>
<div class="tw"><table><thead><tr>
<th data-s="name">School / Business</th><th data-s="city">City</th><th data-s="email">Email</th><th data-s="phone">Mobile</th>
<th data-s="mail">Mail</th><th data-s="sent_at">Sent on</th><th data-s="status">Lead status</th><th>Remarks</th></tr></thead>
<tbody id="tb"></tbody></table></div>
<div class="pager"><button id="prev">‹ Prev</button><span id="pg" class="muted"></span><button id="next">Next ›</button></div>
</main>
<script>
const STATUSES=["","Interested","Call back","Follow up","Meeting fixed","Quotation sent","Converted","Not interested","Wrong number"];
let D={rows:[]},page=0,PS=100,sortK="sent_at",sortDir=-1;
const $=s=>document.querySelector(s);
const esc=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
STATUSES.slice(1).forEach(s=>$("#fStatus").insertAdjacentHTML("beforeend",`<option>${s}</option>`));
async function load(){D=await (await fetch("/api/data")).json();
 const cities=[...new Set(D.rows.map(r=>r.city))].sort();const cur=$("#fCity").value;
 $("#fCity").innerHTML='<option value="">All cities</option>'+cities.map(c=>`<option ${c==cur?"selected":""}>${esc(c)}</option>`).join("");
 $("#gen").textContent="Updated "+D.generated;render();}
function base(){const t=$("#fType").value;return D.rows.filter(r=>t=="all"?true:t=="edu"?r.type!="Other":r.type==t);}
function cards(rows){const c=(f)=>rows.filter(f).length,today=D.today;
 const items=[["Total leads",rows.length,""],["With email",c(r=>r.email),"" ],["Mails sent",c(r=>r.mail=="Sent"),"Sent"],
 ["Sent today",c(r=>r.mail=="Sent"&&r.sent_at.startsWith(today)),"Sent"],["Pending",c(r=>r.mail=="Pending"),"Pending"],
 ["Bounced",c(r=>r.mail=="Bounced"),"Bounced"],["With mobile",c(r=>r.phone),""],["Interested",c(r=>["Interested","Meeting fixed","Quotation sent","Converted"].includes(r.status)),""]];
 $("#cards").innerHTML=items.map(([l,n,m])=>`<div class="card" data-m="${m}"><div class="n">${n.toLocaleString("en-IN")}</div><div class="l">${l}</div></div>`).join("");
 document.querySelectorAll(".card").forEach(e=>e.onclick=()=>{$("#fMail").value=e.dataset.m;page=0;render();});}
function filtered(){const q=$("#q").value.trim().toLowerCase(),city=$("#fCity").value,m=$("#fMail").value,st=$("#fStatus").value,ph=$("#fPhone").checked;
 let rows=base().filter(r=>(!city||r.city==city)&&(!m||r.mail==m)&&(!st||r.status==st)&&(!ph||r.phone)&&
  (!q||(r.name+" "+r.email+" "+r.phone+" "+r.remark+" "+r.category).toLowerCase().includes(q)));
 rows.sort((a,b)=>{const x=a[sortK]||"",y=b[sortK]||"";if(!x&&y)return 1;if(x&&!y)return -1;return x<y?-sortDir:x>y?sortDir:0;});return rows;}
function waLink(p){let d=p.replace(/\D/g,"");if(d.length>=10)d="91"+d.slice(-10);return d.length==12?`https://wa.me/${d}`:"";}
function fmt(t){if(!t)return "";const d=new Date(t);return d.toLocaleDateString("en-IN",{day:"2-digit",month:"short"})+", "+d.toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit"});}
function render(){cards(base());const rows=filtered(),pages=Math.max(1,Math.ceil(rows.length/PS));page=Math.min(page,pages-1);
 $("#count").textContent=rows.length.toLocaleString("en-IN")+" rows";$("#pg").textContent=`Page ${page+1} / ${pages}`;
 $("#tb").innerHTML=rows.slice(page*PS,page*PS+PS).map((r,i)=>{const wa=r.phone?waLink(r.phone):"";
 return `<tr data-k="${esc(r.key)}">
 <td class="name">${r.website?`<a href="${esc(r.website.startsWith("http")?r.website:"http://"+r.website)}" target="_blank">${esc(r.name)}</a>`:esc(r.name)}<small>${esc(r.category)} · ${esc(r.type)}${r.maps?` · <a href="${esc(r.maps)}" target="_blank">map</a>`:""}</small></td>
 <td>${esc(r.city)}</td>
 <td>${r.email?`<a href="mailto:${esc(r.email)}">${esc(r.email)}</a>`:'<span class="muted">-</span>'}</td>
 <td class="phone">${r.phone?`<a href="tel:${esc(r.phone.replace(/\s/g,""))}">${esc(r.phone)}</a>${wa?`<a class="wa" href="${wa}" target="_blank">WhatsApp</a>`:""}`:'<span class="muted">-</span>'}</td>
 <td><span class="pill ${r.mail}">${r.mail}</span></td>
 <td class="muted">${fmt(r.sent_at)}</td>
 <td><select class="st">${STATUSES.map(s=>`<option ${s==r.status?"selected":""} value="${s}">${s||"-"}</option>`).join("")}</select></td>
 <td><textarea class="rm" placeholder="Add remark...">${esc(r.remark)}</textarea><div class="saved">${r.updated?"saved "+esc(r.updated):""}</div></td></tr>`}).join("");}
async function save(tr,patch){const key=tr.dataset.k;const r=D.rows.find(x=>x.key==key);
 const res=await (await fetch("/api/remark",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({key,...patch})})).json();
 Object.assign(r,patch,{updated:res.updated});tr.querySelector(".saved").textContent="saved "+res.updated;}
$("#tb").addEventListener("change",e=>{const tr=e.target.closest("tr");if(e.target.classList.contains("st"))save(tr,{status:e.target.value});
 if(e.target.classList.contains("rm"))save(tr,{remark:e.target.value});});
["#q","#fType","#fCity","#fMail","#fStatus","#fPhone"].forEach(s=>$(s).addEventListener("input",()=>{page=0;render();}));
document.querySelectorAll("th[data-s]").forEach(th=>th.onclick=()=>{const k=th.dataset.s;sortDir=sortK==k?-sortDir:1;sortK=k;render();});
$("#prev").onclick=()=>{if(page>0){page--;render();}};$("#next").onclick=()=>{page++;render();};
$("#reloadBtn").onclick=load;
$("#bounceBtn").onclick=async()=>{const b=$("#bounceBtn");b.textContent="Checking...";const r=await (await fetch("/api/refresh-bounces",{method:"POST"})).json();
 b.textContent=r.error?"Error":"Bounced: "+r.bounced;await load();};
$("#exportBtn").onclick=()=>{const rows=filtered(),cols=["name","type","category","city","email","phone","mail","sent_at","status","remark","website"];
 const csv=[cols.join(",")].concat(rows.map(r=>cols.map(c=>'"'+String(r[c]??"").replace(/"/g,'""')+'"').join(","))).join("\n");
 const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["﻿"+csv],{type:"text/csv"}));a.download="leads_export.csv";a.click();};
load();setInterval(()=>{if(!document.querySelector("textarea:focus"))load();},60000);
</script></body></html>"""


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    if not os.path.exists(BOUNCED):
        try:
            refresh_bounces()
        except Exception as e:
            print("bounce check skipped:", e)
    srv = ThreadingHTTPServer(("127.0.0.1", PORT), H)
    url = f"http://localhost:{PORT}"
    print(f"Dashboard running at {url}  (Ctrl+C to stop)")
    if "--no-browser" not in sys.argv:
        threading.Timer(1, lambda: webbrowser.open(url)).start()
    srv.serve_forever()
