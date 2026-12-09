const thumbnail = document.querySelector('.post-video img');
if (thumbnail) {
  const hideBrokenImage = () => { thumbnail.hidden = true; };
  thumbnail.addEventListener('error', hideBrokenImage);
  if (thumbnail.complete && !thumbnail.naturalWidth) hideBrokenImage();
}
