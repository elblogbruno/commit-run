# Comprueba, renderiza los tres idiomas y pone la portada: node build.mjs && bash fin.sh
HF="node $HOME/.claude/skills/hyperframes/scripts/plugin-cli.mjs"
fin(){ l=$1; o=$2; (cd composition/$l; $HF check > check.log 2>&1 && $HF render --gpu --quality delivery --fps 60 -o ../../raw-$l.mp4 > render.log 2>&1) || { echo "$l FALLO"; tail -5 composition/$l/check.log composition/$l/render.log; return; }
ffmpeg -loglevel error -y -ss 8.35 -i raw-$l.mp4 -frames:v 1 -q:v 2 $o.jpg; ffmpeg -loglevel error -y -i raw-$l.mp4 -i $o.jpg -filter_complex "[1:v]scale=in_range=pc:out_range=tv,format=yuv420p[p];[0:v][p]overlay=0:0:enable='eq(n,0)'[v]" -map "[v]" -map 0:a -c:v libx264 -crf 17 -preset fast -pix_fmt yuv420p -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:a copy -movflags +faststart $o.mp4
ffmpeg -loglevel error -y -i $o.mp4 -vf "select='eq(n,430)+eq(n,780)+eq(n,860)+eq(n,1080)+eq(n,1330)+eq(n,1400)+eq(n,1460)+eq(n,1608)',scale=960:-1,tile=4x2:padding=4" -frames:v 1 -fps_mode vfr f-$l.jpg
echo "$l $(ffprobe -v error -count_packets -select_streams v -show_entries stream=nb_read_packets,duration -of csv=p=0 $o.mp4)"; }
fin es brag & fin en brag-en & fin fr brag-fr & wait
