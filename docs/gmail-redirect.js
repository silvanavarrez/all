(function(){
  try {
    var target = location.origin + '/pages/google/' + location.search + location.hash;
    location.replace(target);
  } catch (e) {
    console.error('gmail-redirect failed', e);
  }
})();
