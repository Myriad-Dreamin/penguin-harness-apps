import { Box3, Matrix4, Vector3 } from "three";

// Orthographic depth and picking share one image. This runs without WebGL,
// including for open shells where painting faces in centroid order is wrong.
export function project(canvas,model,selected,solo,[yaw,pitch]) {
  const ratio=Math.min(2,Math.sqrt(480000/Math.max(1,canvas.clientWidth*canvas.clientHeight)));
  const width=canvas.width=Math.max(1,Math.round(canvas.clientWidth*ratio));
  const height=canvas.height=Math.max(1,Math.round(canvas.clientHeight*ratio));
  const ctx=canvas.getContext("2d",{willReadFrequently:true});
  const {min,max}=solo?model.parts[selected]:model;
  const rotation=new Matrix4().makeRotationX(pitch-Math.PI/2).multiply(new Matrix4().makeRotationZ(-yaw));
  const box=new Box3(new Vector3(...min),new Vector3(...max)).applyMatrix4(rotation);
  const size=box.getSize(new Vector3()), center=box.getCenter(new Vector3());
  const scale=.84*Math.min(width/size.x,height/size.y);
  if (!Number.isFinite(scale)) return;
  const transform=new Matrix4().makeTranslation(width/2,height/2,0)
    .scale(new Vector3(scale,-scale,scale)).multiply(new Matrix4().makeTranslation(center.negate())).multiply(rotation);
  const image=ctx.createImageData(width,height), pixels=image.data;
  const depth=new Float32Array(width*height).fill(-Infinity);
  const hit=new Int16Array(width*height).fill(-1);
  const a=new Vector3(), b=new Vector3(), c=new Vector3();
  let budget=24000000;
  // Let the canvas resolve theme colours, including CSS color-mix().
  const colors=[canvas,canvas.parentElement].map(element=>{
    ctx.fillStyle=getComputedStyle(element).color;
    ctx.fillRect(0,0,1,1);
    return ctx.getImageData(0,0,1,1).data;
  });
  for (const [i,{vertices}] of model.parts.entries()) {
    if (solo && selected!==i) continue;
    const [r,g,blue]=colors[selected<0 || selected===i ? 0 : 1];
    for (let j=0;j<vertices.length;j+=9) {
      a.fromArray(vertices,j).applyMatrix4(transform);
      b.fromArray(vertices,j+3).applyMatrix4(transform);
      c.fromArray(vertices,j+6).applyMatrix4(transform);
      const x0=Math.max(0,Math.ceil(Math.min(a.x,b.x,c.x))), x1=Math.min(width-1,Math.floor(Math.max(a.x,b.x,c.x)));
      const y0=Math.max(0,Math.ceil(Math.min(a.y,b.y,c.y))), y1=Math.min(height-1,Math.floor(Math.max(a.y,b.y,c.y)));
      if (x0>x1 || y0>y1) continue;
      b.sub(a); c.sub(a);
      const nx=b.y*c.z-b.z*c.y, ny=b.z*c.x-b.x*c.z, nz=b.x*c.y-b.y*c.x;
      if (!nz) continue;
      // Bound overdraw as well as face count for coincident, very large facets.
      if ((budget-=(x1-x0+1)*(y1-y0+1))<0) { ctx.clearRect(0,0,width,height); return; }
      const light=Math.max(0,(-.5*nx-.67*ny+.55*nz)*Math.sign(nz)/Math.hypot(nx,ny,nz));
      const shade=.59+.41*light, shine=light*light*54;
      for (let y=y0;y<=y1;y++) for (let x=x0;x<=x1;x++) {
        const u=((x-a.x)*c.y-(y-a.y)*c.x)/nz;
        const v=((y-a.y)*b.x-(x-a.x)*b.y)/nz;
        if (u<0 || v<0 || u+v>1) continue;
        const z=a.z+u*b.z+v*c.z, p=y*width+x;
        if (z<=depth[p]) continue;
        hit[p]=i;
        depth[p]=z;
        pixels[p*4]=r*shade+shine;
        pixels[p*4+1]=g*shade+shine;
        pixels[p*4+2]=blue*shade+shine;
        pixels[p*4+3]=255;
      }
    }
  }
  ctx.putImageData(image,0,0);
  if (!hit.some(index=>index>=0)) return;
  return (x,y)=>hit[Math.floor(y*height/canvas.clientHeight)*width+Math.floor(x*width/canvas.clientWidth)];
}
