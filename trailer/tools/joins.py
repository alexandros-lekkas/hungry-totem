"""joins.py <film> <cut.json> <out.jpg>: the last picture before and the first two after every cut."""
import json,sys,subprocess
cut=json.load(open(sys.argv[2])); t=0; n=[]
for s in cut['shots'][:-1]: t+=s['sec']; k=round(t*24); n+=[k-1,k,k+1]
sel='+'.join(f'eq(n,{k})' for k in n)
subprocess.run(['ffmpeg','-y','-v','error','-i',sys.argv[1],'-vf',f"select='{sel}',scale=280:-1,tile=9x{-(-len(n)//9)}",'-fps_mode','passthrough','-frames:v','1',sys.argv[3]],check=True)
