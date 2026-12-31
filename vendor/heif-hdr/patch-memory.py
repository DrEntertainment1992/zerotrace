# Deterministic limit-only patch for unmodified npm libheif-js 1.23.7 binary.
from pathlib import Path
import sys,gzip,hashlib
def dec(b,p):
 n=s=0
 while True:
  x=b[p];p+=1;n|=(x&127)<<s;s+=7
  if x<128:return n,p
def enc(n):
 out=[]
 while n>=128:out.append(n&127|128);n>>=7
 return bytes(out+[n])
def patch(b):
 assert b[:8]==b'\0asm\1\0\0\0';p=8;o=bytearray(b[:8]);seen=0
 while p<len(b):
  t=b[p];n,s=dec(b,p+1);e=s+n;data=b[s:e]
  if t==5:
   count,k=dec(data,0);flags,k=dec(data,k);minimum,k=dec(data,k);maximum,k=dec(data,k)
   assert (count,flags,minimum,maximum,k)==(1,1,260,32768,len(data));data=enc(1)+enc(1)+enc(260)+enc(4096);seen+=1
  o.extend(bytes([t])+enc(len(data))+data);p=e
 assert seen==1;return bytes(o)
if __name__=='__main__':
 raw=patch(Path(sys.argv[1]).read_bytes());Path(sys.argv[2]).write_bytes(gzip.compress(raw,compresslevel=9,mtime=0));print(len(raw),hashlib.sha256(raw).hexdigest())
