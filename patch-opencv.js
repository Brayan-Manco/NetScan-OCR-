const fs = require('fs');
const path = require('path');

function patchOpenCV() {
  console.log('--- Patching @u4/opencv4nodejs to disable tracking module ---');

  const opencvDir = path.join(__dirname, 'node_modules', '@u4', 'opencv4nodejs');
  
  if (!fs.existsSync(opencvDir)) {
    console.error('Error: node_modules/@u4/opencv4nodejs not found. Run npm install --ignore-scripts first.');
    process.exit(1);
  }

  // 1. Patch binding.gyp (Remove cc/tracking/ sources)
  const gypPath = path.join(opencvDir, 'binding.gyp');
  if (fs.existsSync(gypPath)) {
    const gypContent = fs.readFileSync(gypPath, 'utf8');
    const lines = gypContent.split(/\r?\n/);
    const filteredLines = lines.filter(line => !line.includes('cc/tracking/'));
    fs.writeFileSync(gypPath, filteredLines.join('\n'), 'utf8');
    console.log('Successfully patched binding.gyp (removed tracking sources).');
  } else {
    console.warn('Warning: binding.gyp not found at', gypPath);
  }

  // 2. Patch opencv_modules.h (Force undefine HAVE_OPENCV_TRACKING)
  // This prevents tracking compilation flags in C++ which lead to undefined symbols at runtime.
  const modulesHeaderPath = path.join(opencvDir, 'cc', 'opencv_modules.h');
  if (fs.existsSync(modulesHeaderPath)) {
    let content = fs.readFileSync(modulesHeaderPath, 'utf8');
    if (!content.includes('#undef HAVE_OPENCV_TRACKING')) {
      content = content.replace(
        '#ifdef HAVE_OPENCV_HIGHGUI',
        '#undef HAVE_OPENCV_TRACKING\n\n#ifdef HAVE_OPENCV_HIGHGUI'
      );
      fs.writeFileSync(modulesHeaderPath, content, 'utf8');
      console.log('Successfully patched opencv_modules.h (undefine HAVE_OPENCV_TRACKING).');
    }
  } else {
    console.warn('Warning: opencv_modules.h not found at', modulesHeaderPath);
  }

  // 3. Patch opencv4nodejs.cc (Disable tracking checks completely)
  // Since headers of other modules might re-include <opencv2/opencv_modules.hpp> and
  // re-define HAVE_OPENCV_TRACKING, we change #ifdef HAVE_OPENCV_TRACKING to #if 0 directly.
  const ccPath = path.join(opencvDir, 'cc', 'opencv4nodejs.cc');
  if (fs.existsSync(ccPath)) {
    let content = fs.readFileSync(ccPath, 'utf8');
    if (content.includes('HAVE_OPENCV_TRACKING')) {
      content = content.replace(/#ifdef HAVE_OPENCV_TRACKING/g, '#if 0');
      fs.writeFileSync(ccPath, content, 'utf8');
      console.log('Successfully patched opencv4nodejs.cc (changed HAVE_OPENCV_TRACKING to #if 0).');
    }
  } else {
    console.warn('Warning: opencv4nodejs.cc not found at', ccPath);
  }

  // 4. Patch compileLib.js (both CommonJS and ESM) to filter out tracking module
  const libFiles = [
    path.join(opencvDir, 'cjs', 'install', 'compileLib.js'),
    path.join(opencvDir, 'esm', 'install', 'compileLib.js')
  ];

  libFiles.forEach(libPath => {
    if (fs.existsSync(libPath)) {
      let content = fs.readFileSync(libPath, 'utf8');
      
      // Replace the libPath filter to also exclude 'tracking'
      const target = 'libsInDir.filter(lib => lib.libPath)';
      const replacement = "libsInDir.filter(lib => lib.libPath && lib.opencvModule !== 'tracking')";
      
      if (content.includes(target)) {
        content = content.replace(target, replacement);
        fs.writeFileSync(libPath, content, 'utf8');
        console.log(`Successfully patched compileLib.js at ${path.relative(__dirname, libPath)}.`);
      } else {
        console.warn(`Warning: Target pattern not found in ${path.relative(__dirname, libPath)}.`);
      }
    } else {
      console.warn('Warning: compileLib.js not found at', libPath);
    }
  });

  console.log('--- Patching complete ---');
}

patchOpenCV();
