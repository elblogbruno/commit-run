# Bucle del juego: la pieza del vídeo en 16 compases, circular (las colas del final suenan al principio).
# Uso: python loop.py SALIDA.mp3
import re, subprocess, sys, pathlib
import numpy as np
from scipy.io import wavfile
src=pathlib.Path(__file__).with_name('music.py').read_text(encoding='utf8')
MP3=sys.argv[1]; sys.argv=['','','']
exec(src[:src.index('H1=2*BAR')])                                   # instrumentos
exec(src[src.index("CH={'Am'"):src.index('add(drums,boom(),H1')])   # acordes, melodía y compás
N=round(16*BAR*SR); drums,mus,wet=(np.zeros((N,2)) for _ in range(3))
def add(buf,x,t,g=1,pan=0):                                         # como la original, pero da la vuelta
    x=x if x.ndim==2 else np.stack([x*(1-max(0,pan)),x*(1+min(0,pan))],1); np.add.at(buf,(int(t*SR)+np.arange(len(x)))%N,g*x)
SEQ=['Am','F','C','G']
for k in range(8): bar(k*BAR,SEQ[k%4],min(k,7),LEAD[k] if 1<=k<=6 else None)
for k in range(8,12):                                               # respiro: arpegio y pulso
    r,ns=CH[SEQ[k%4]]; s=saw(f0(r),BAR); add(mus,flt(s,'low',260)*env(len(s),.05,.2)[:,None],k*BAR,.6)
    for i in range(16): add(wet,pluck([ns[0],ns[1],ns[2],ns[3],ns[2],ns[1]][i%6]+12),k*BAR+i*B/4,.13,pan=.5*(-1)**i)
    for i in (0,2): add(drums,kick(.7),k*BAR+i*B,.6)
    for i in range(8): add(drums,hat(),k*BAR+i*B/2+B/4,.08,pan=.3)
for k in range(12,16): bar(k*BAR,SEQ[k%4],k-10,None)                # vuelve sin melodía
for i in range(8): add(drums,snare(),16*BAR-B+i*B/8,.05+.025*i)
add(drums,boom(),0,.5)
n=int(1.9*SR); ir=np.stack([flt(rng.normal(size=n),'low',6500)*np.exp(-np.arange(n)/SR*3.1) for _ in 'LR'],1); ir/=np.sqrt((ir**2).sum(0))
rev=lambda x:np.fft.irfft(np.fft.rfft(x,axis=0)*np.fft.rfft(ir,N,axis=0),N,axis=0)
duck=np.ones(N)
for i in [*range(32),*range(32,48,2),*range(48,64)]:
    a=int(i*B*SR); m=min(N-a,int(B*SR)); duck[a:a+m]=1-.45*np.exp(-np.arange(m)/SR*9)
x=drums+(mus+wet*.8)*duck[:,None]+rev(wet*.55+mus*.12+drums*.10)
x=flt(np.concatenate([x,x]),'high',28)[N:]; x=np.tanh(x*1.15/np.percentile(abs(x),99.7)); x*=.89/abs(x).max()
jump=abs(x[0]-x[-1]).max(); usual=np.percentile(abs(np.diff(x,axis=0)),99.9); print('salto en la costura %.4f, normal %.4f, rms %.3f'%(jump,usual,np.sqrt((x**2).mean()))); assert jump<=usual*1.5
# 0,3 s de más: el juego repite desde 0,1 s y así da igual el silencio que meta el MP3
w=pathlib.Path(MP3).with_suffix('.wav'); wavfile.write(w,SR,(np.concatenate([x,x[:int(.3*SR)]])*32767).astype(np.int16))
subprocess.run(['ffmpeg','-y','-loglevel','error','-i',w,'-c:a','libmp3lame','-b:a','128k',MP3],check=True); w.unlink()
