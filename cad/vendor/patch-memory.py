from pathlib import Path
import sys
def dec(b,p):
    val=0;shift=0
    while True:
        c=b[p];p+=1;val|=(c&127)<<shift;shift+=7
        if c<128:return val,p
def enc(v):
    out=[]
    while v>=128:out.append((v&127)|128);v>>=7
    return bytes(out+[v])
def patch(b):
    assert b[:8]==b'\x00asm\x01\0\0\0'
    o=bytearray(b[:8]);p=8;patched=0
    while p<len(b):
        tag=b[p];n,s=dec(b,p+1);e=s+n;data=b[s:e]
        if tag==5:
            count,k=dec(data,0);flags,k=dec(data,k);minimum,k=dec(data,k);maximum,k=dec(data,k)
            assert (count,flags,minimum,maximum,k)==(1,1,16384,65536,len(data))
            data=enc(1)+enc(1)+enc(1024)+enc(3072)
            patched+=1
        o.extend(bytes([tag])+enc(len(data))+data);p=e
    assert patched==1
    return o
if __name__=='__main__':Path(sys.argv[2]).write_bytes(patch(Path(sys.argv[1]).read_bytes()))
