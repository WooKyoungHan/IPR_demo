// Only transferable RGB and bitstream buffers cross this boundary.
// No image from the visitor is sent to a service.
import * as codec from './codec/iprl.js';
import * as portable from './submission/decoder.js';

self.onmessage = async ({data}) => {
  try {
    let {file, pixels, width, height, mode} = data;
    let bits = 8, verification = 1, method;
    const tag = file && String.fromCharCode(...file.subarray(0,4));
    if(mode==='encode') {
      if(file) {
        const src = await portable.decode(file);
        if(src.bits!==8 || src.verification!==1) throw Error('The sample did not pass verification.');
        ({px:pixels, w:width, h:height}=src);
      }
      await codec.ready();
      self.postMessage({status:'Encoding RGB with IPR-L…'});
      file = await codec.encode(pixels,width,height);
      self.postMessage({status:'Decoding and comparing RGB values…'});
      const out = await codec.decode(file);
      if(out.width!==width || out.height!==height || out.rgb.length!==pixels.length) throw Error('Image dimensions changed.');
      for(let i=0;i<pixels.length;i++) if(out.rgb[i]!==pixels[i]) throw Error('The RGB round trip failed.');
      pixels = out.rgb;
      method='IPR-L';
    } else if(tag==='IPRL') {
      ({rgb:pixels,width,height}=await codec.decode(file));
      method='IPR-L';
    } else {
      const out = await portable.decode(file);
      ({px:pixels,w:width,h:height,bits,verification}=out);
      method=out.fmt===1?'IPR-I':'IPR-L + MDL';
    }
    self.postMessage({file,pixels,width,height,bits,verification,method},[file.buffer,pixels.buffer]);
  } catch(error) {
    self.postMessage({error:error.message || 'Unable to process this file.'});
  }
};
