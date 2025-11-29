// Redirect within the sina folder to the actual sina.html file
(function(){
  try {
    var target = location.origin + location.pathname + 'sina.html' + location.search + location.hash;
    location.replace(target);
  } catch (e) {
    console.error('sina-redirect failed', e);
  }
})();
