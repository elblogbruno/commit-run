# Pieza original a 132 BPM. Compás = 4*60/132 s. Salida: music.wav y sfx.wav (25 s).
import numpy as np, subprocess, sys
from scipy.signal import butter, sosfilt, fftconvolve
from scipy.io import wavfile
SK=sys.argv[1]; OUT=sys.argv[2]; SR=48000; DUR=25+240/132; N=int(SR*DUR); B=60/132; BAR=4*B; rng=np.random.default_rng(7)
f0=lambda m:440*2**((m-69)/12)
def flt(x,kind,fc): return sosfilt(butter(2,fc,kind,fs=SR,output='sos'),x,axis=0)
def add(buf,x,t,g=1,pan=0):
    i=int(t*SR); x=x if x.ndim==2 else np.stack([x*(1-max(0,pan)),x*(1+min(0,pan))],1); e=min(len(buf),i+len(x)); buf[i:e]+=g*x[:e-i]
def saw(f,d,det=(-.10,-.04,0,.05,.11)):
    t=np.arange(int(d*SR))/SR; L=np.zeros((len(t),2))
    for k,c in enumerate(det):
        ph=(t*f*2**(c/12)+rng.random())%1; dt=f/SR; s=2*ph-1; a=ph<dt; b=ph>1-dt   # polyBLEP
        x=ph[a]/dt; s[a]-=2*x-x*x-1; x=(ph[b]-1)/dt; s[b]-=x*x+2*x+1; p=k/(len(det)-1); L[:,0]+=s*(1-p*.7); L[:,1]+=s*(.3+p*.7)
    return L/len(det)
def env(n,a,r): e=np.ones(n); a=int(a*SR); r=int(r*SR); e[:a]=np.linspace(0,1,a); e[-r:]*=np.linspace(1,0,r)**1.5; return e
def kick(g=1,lo=45):
    t=np.arange(int(.5*SR))/SR; return g*np.tanh(2.2*np.sin(2*np.pi*(lo*t+22*(1-np.exp(-t*38))/3.2))*np.exp(-t*7.5))
def tom(f=70):
    t=np.arange(int(1.1*SR))/SR; b=np.sin(2*np.pi*(f*t+9*(1-np.exp(-t*22))/3))*np.exp(-t*4.6); return np.tanh(1.8*(b+flt(rng.normal(size=len(t)),'low',900)*np.exp(-t*30)*.6))
def snare():
    t=np.arange(int(.35*SR))/SR; return np.tanh(1.4*(flt(rng.normal(size=len(t)),'high',1400)*np.exp(-t*15)*.6+np.sin(2*np.pi*190*t)*np.exp(-t*24)))
def hat(d=.05): t=np.arange(int(.2*SR))/SR; return flt(rng.normal(size=len(t)),'high',8000)*np.exp(-t/d*2)*.5
def boom():
    t=np.arange(int(3*SR))/SR; return np.tanh(1.7*np.sin(2*np.pi*(34*t+30*(1-np.exp(-t*7))/5))*np.exp(-t*1.5))+flt(rng.normal(size=len(t)),'low',2600)*np.exp(-t*5)*.45
def riser(d,lo=300,hi=7000):
    n=int(d*SR); x=rng.normal(size=n); out=np.zeros(n); h=1024
    for i in range(0,n,h): out[i:i+h]=0
    k=8; segs=np.linspace(0,1,k)
    for j in range(k): out+=flt(x,'band',[lo*(hi/lo)**segs[j]*.7,min(20000,lo*(hi/lo)**segs[j]*1.4)])*np.clip(1-abs(np.linspace(0,1,n)-segs[j])*(k-1),0,1)
    return out*np.linspace(0,1,n)**2.2
def pluck(m,d=.5): t=np.arange(int(d*SR))/SR; f=f0(m); return sum(np.sin(2*np.pi*f*h*t)*np.exp(-t*(6+3*h))/h for h in (1,2,3,4,6))
drums,mus,wet=(np.zeros((N,2)) for _ in range(3))
H1=2*BAR; CR=9*BAR+3*B; FIN=12*BAR; END=FIN+2*BAR; A=45
# 1. tensión: pedal grave y arpegio que se abre
t=np.arange(int(H1*SR))/SR; d=saw(f0(33),H1); d=flt(d,'low',240)*(np.linspace(.15,1,len(d))**1.5)[:,None]; add(mus,d,0,.75)
for i in range(32):
    m=[69,72,76,79,81,79,76,72][i%8]; add(wet,pluck(m+(12 if i>=24 else 0)),i*B/4,.05+.11*(i/32)**1.3,pan=.5*(-1)**i)
for i in range(4): add(drums,tom(58),i*2*B,.34+.08*i)
for i in range(8): add(drums,snare(),H1-B+i*B/8,.06+.035*i)
add(wet,riser(H1-.03),0,.30)
# 2-4. impulso: Am F C G | Am F
CH={'Am':(33,[57,60,64,69]),'F':(29,[57,60,65,69]),'C':(36,[55,60,64,67]),'G':(31,[55,59,62,67])}
LEAD={0:[76,None,76,79,81,None,79,76],1:[77,None,76,72,69,None,72,None],2:[79,None,79,76,79,None,84,None],3:[83,None,81,79,74,None,79,None],4:[81,None,84,81,88,None,84,81],5:[84,None,81,77,81,None,84,86],6:[88,None,86,84,79,None,84,None]}
def bar(t0,ch,k,lead=None,full=1,beats=4):
    r,ns=CH[ch]; D=beats*B
    for n in ns:
        s=saw(f0(n),D); e=env(len(s),.02,.08)*(.62+.38*np.exp(-np.arange(len(s))/SR*3)); add(mus,flt(s,'low',2200+350*k)*e[:,None],t0,.15*full); 
        if n==ns[-1]: add(wet,flt(saw(f0(n+12),D),'low',3600)*e[:,None],t0,.05*full)
    for i in range(beats*4):   # ostinato
        if i%4==3 and i%8!=7: pass
        s=saw(f0(r+(12 if i%4==2 else 0)),B/4*.92,(-.06,0,.06)); e=np.exp(-np.arange(len(s))/SR*13); add(mus,flt(s,'low',900+120*k)*e[:,None],t0+i*B/4,.62)
    for i in range(beats):
        add(drums,kick(),t0+i*B,.80)
        if i%2: add(drums,snare(),t0+i*B,.40)
        for j in (1,2,3): add(drums,hat(.05 if j!=2 else .11),t0+i*B+j*B/4,.09 if j!=2 else .16,pan=.3)
    if beats==4:
        for i,g in ((0,.55),(1.5,.38),(2.5,.42),(3.5,.32)): add(drums,tom(62 if i else 50),t0+i*B,g*.8)
    if lead:
        for i,m in enumerate(lead[:beats*2]):
            if m: s=saw(f0(m),B/2*(1.9 if i+1<len(lead) and lead[i+1] is None else .95)); add(wet,flt(s,'low',4200)*env(len(s),.008,.06)[:,None],t0+i*B/2,.17)
add(drums,boom(),H1,.85)
for k,c in enumerate(['Am','F','C','G','Am','F','C']): bar(H1+k*BAR,c,k,LEAD[k] if k>=1 else None)
bar(9*BAR,'G',7,None,1.1,3)
for i in range(12): add(drums,snare(),CR-1.5*B+i*B/8,.08+.022*i)
add(wet,riser(3*B-.02,500,9000),CR-3*B,.32)
# 5. choque: golpe y casi silencio
add(drums,boom(),CR,1.15); add(wet,boom()*.4,CR,.6)
s=saw(f0(33),FIN-CR,(0,0)); add(mus,flt(s,"low",170)*env(len(s),.4,.5)[:,None],CR,.15)
for i,m in enumerate([81,76,72,69]): add(wet,pluck(m,1.6),CR+(1.5+i*1.5)*B,.17,pan=.3*(-1)**i)
for i in (3,3.35,5,5.35,7,7.35): add(drums,kick(.5,40),CR+i*B,.40)
add(wet,riser(2*B-.02,400,8000),FIN-2*B,.30)
for i in range(8): add(drums,snare(),FIN-B+i*B/8,.05+.03*i)
# 6. final
add(drums,boom(),FIN,1.0); bar(FIN,'Am',7,[81,None,84,81,88,None,84,86],1.1); bar(FIN+BAR,'F',7,[88,None,86,84,81,None,83,None],1.1)
add(drums,boom(),END,1.05)
for n in (33,45,57,64,69,76): s=saw(f0(n),DUR-END); e=np.exp(-np.arange(len(s))/SR*1.9)*env(len(s),.005,.25); add(mus,flt(s,'low',2600)*e[:,None],END,.17)
# espacio, bombeo y salida
n=int(1.9*SR); ir=np.stack([flt(rng.normal(size=n),'low',6500)*np.exp(-np.arange(n)/SR*3.1) for _ in 'LR'],1); ir/=np.sqrt((ir**2).sum(0))
rev=lambda x:np.stack([fftconvolve(x[:,c],ir[:,c])[:N] for c in (0,1)],1)
duck=np.ones(N)
for t0 in [H1+i*B for i in range(28+3)]+[FIN+i*B for i in range(8)]:
    i=int(t0*SR); m=min(N-i,int(B*SR)); duck[i:i+m]=np.minimum(duck[i:i+m],1-.45*np.exp(-np.arange(m)/SR*9))
body=(mus+wet*.8)*duck[:,None]
gate=np.ones(N); i=int(CR*SR); gate[i-int(.004*SR):i]=0   # corte seco en el choque
pre=np.zeros((N,2)); pre[:]=drums+body+rev(wet*.55+mus*.12+drums*.10); 
x=flt(pre,'high',28); x=np.tanh(x*1.15/np.percentile(abs(x),99.7)); x*=env(N,.01,.5)[:,None]; x*=.89/abs(x).max()
wavfile.write(OUT+'/music.wav',SR,(x*32767).astype(np.int16))
# efectos
def ogg(p):
    r=subprocess.run(['ffmpeg','-loglevel','error','-i',f'{SK}/{p}','-f','f32le','-ac','2','-ar',str(SR),'-'],capture_output=True,check=True).stdout; return np.frombuffer(r,np.float32).reshape(-1,2)
sfx=np.zeros((N,2)); keys=[ogg(f'keyboard/keypress-{i:03d}.wav') for i in range(1,17)]
def whoosh(d): n=int(d*SR); return flt(rng.normal(size=n),'band',[350,3200])*np.sin(np.linspace(0,np.pi,n))**3
for i in range(26): add(sfx,ogg('ui/click3.ogg') if False else keys[i%16],.12+i*.095,.10+.008*i)
add(sfx,whoosh(1.0),H1-.85,.55); add(sfx,whoosh(1.5),H1+.3,.25)
for k in (4,5,6,7,8): add(sfx,whoosh(.36),k*BAR-.2,.30)
for i in range(4): add(sfx,keys[(i*5)%16],7*BAR+.04+i*.09,.75)
for i in range(16): add(sfx,keys[(i*7)%16],8*BAR+.03+i*.026,.6)
for k in (7,8): add(sfx,ogg('impact/impactPunch_medium_000.ogg'),k*BAR+B,.7); add(sfx,ogg('impact/impactGlass_light_001.ogg'),k*BAR+B,.4)
BX=6*BAR+2*B; add(sfx,ogg('impact/impactGlass_light_002.ogg'),BX,.8); add(sfx,ogg('casino/chips-collide-1.ogg'),BX,.5)
for i in range(12): add(sfx,ogg('ui/click3.ogg'),BX+.03+i/14,.22+.015*i)
add(sfx,ogg('impact/impactBell_heavy_003.ogg'),7*BAR,.35)
add(sfx,ogg('impact/impactPunch_heavy_000.ogg'),CR,1.0); add(sfx,ogg('impact/impactPlate_heavy_000.ogg'),CR,.55); add(sfx,ogg('impact/impactGlass_heavy_002.ogg'),CR+.03,.45)
add(sfx,whoosh(1.0),FIN-.05,.5); add(sfx,ogg('impact/impactBell_heavy_000.ogg'),FIN,.45)
sfx=np.tanh(sfx); wavfile.write(OUT+'/sfx.wav',SR,(sfx*.9/max(1,abs(sfx).max())*32767).astype(np.int16))
rms=lambda a,b:round(float(20*np.log10(np.sqrt((x[int(a*SR):int(b*SR)]**2).mean())+1e-9)),1)
print('RMS dB: intro',rms(0,H1),'impulso',rms(H1,9*BAR),'choque',rms(CR+1.5,FIN-1),'final',rms(FIN,END),'pico',abs(x).max())
assert rms(H1,9*BAR)>rms(0,H1)+4 and rms(CR+1.5,FIN-1)<rms(H1,9*BAR)-6
