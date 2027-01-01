"""Exact detached C22 first-width click diagnostic composition only. No runtime driver execution."""
from hashlib import sha256
BASE_SHA='121645eb044d801c367cc66dd14439d57f4d43b0eb9ffd69b75acb6b94822cda'
BROWSER_SHA='50d4041ba9a09bcf29bbe226461b65f8910f75482f09476197674519c474b6de'
ANCHOR='    return source[:a]+part+source[b:]\ndef transform_stage6'
SUMMARY="        ('PRODUCER_BOUNDARY', 'PASS original producer supply consent foreign and signed-out boundary'),\n"
LABEL='PRODUCER_ORDERS_FIRST_WIDTH_CLICK_OBSERVER_READY'
MARKER="      if(firstClick){try{console.error('JOINED_DIAG_STAGE "+LABEL+"')}catch{/* diagnostic only */}}\n"
PAIRS=(
 ('const verify=async (trigger, firstReload=false)=>{','const verify=async (trigger, firstReload=false, firstClick=false)=>{'),
 ("if(!firstReload && secondWidthDiagnostic!=='reload')return;","if(!firstClick && !firstReload && secondWidthDiagnostic!=='reload')return;"),
 ("        if(kind&&['DUPLICATE_REQUEST','MATCHER_THROW','HTTP_FAILURE','REQUEST_FAILED','READ_THROW','TIMEOUT_NO_REQUEST','TIMEOUT_WAIT_RESPONSE','TIMEOUT_WAIT_BODY','CAPTURED_BODY_OR_DECODE'].includes(code))\n          console.error('JOINED_DIAG_STAGE PRODUCER_GATE_'+kind+'_'+code);", "        if(kind&&['DUPLICATE_REQUEST','MATCHER_THROW','HTTP_FAILURE','REQUEST_FAILED','READ_THROW','TIMEOUT_NO_REQUEST','TIMEOUT_WAIT_RESPONSE','TIMEOUT_WAIT_BODY','CAPTURED_BODY_OR_DECODE'].includes(code)){\n          if(firstClick){try{console.error('JOINED_DIAG_STAGE PRODUCER_GATE_'+kind+'_'+code)}catch{/* diagnostic only */}}\n          else console.error('JOINED_DIAG_STAGE PRODUCER_GATE_'+kind+'_'+code);\n        }"),
 ("if(firstReload || secondWidthDiagnostic==='reload')console.error('JOINED_DIAG_STAGE PRODUCER_GATE_TRIGGER_REJECTED');","if(firstClick){try{console.error('JOINED_DIAG_STAGE PRODUCER_GATE_TRIGGER_REJECTED')}catch{/* diagnostic only */}}\n        else if(firstReload || secondWidthDiagnostic==='reload')console.error('JOINED_DIAG_STAGE PRODUCER_GATE_TRIGGER_REJECTED');"),
 ('      try {\n      const [permission,listing]=await Promise.all([gate.results.permission,gate.results.listing,trigger().catch(error=>{\n','      try {\n'+MARKER+'      const [permission,listing]=await Promise.all([gate.results.permission,gate.results.listing,trigger().catch(error=>{\n'),
 ('await verify(()=>link.click());','await verify(()=>link.click(),false,width===390);'),
)
INSERT='    for old,new in '+repr(PAIRS)+':\n        if part.count(old)!=1:raise ValueError(\'FIRST_CLICK_DIAGNOSTIC_SOURCE_DRIFT\')\n        part=part.replace(old,new,1)\n'
ROW=f"        ({LABEL!r}, {'JOINED_DIAG_STAGE '+LABEL!r}),\n"
def digest(s):return sha256(s.encode()).hexdigest()
def need(v):
 if not v:raise ValueError('FIRST_CLICK_DIAGNOSTIC_SOURCE_DRIFT')
def compose(s):
 need(digest(s)==BASE_SHA and s.count(ANCHOR)==s.count(SUMMARY)==1 and LABEL not in s)
 return s.replace(ANCHOR,INSERT+ANCHOR,1).replace(SUMMARY,ROW+SUMMARY,1)
def inverse(s):
 need(s.count(INSERT+ANCHOR)==s.count(ROW+SUMMARY)==1)
 b=s.replace(INSERT+ANCHOR,ANCHOR,1).replace(ROW+SUMMARY,SUMMARY,1)
 need(digest(b)==BASE_SHA and compose(b)==s)
 return b
