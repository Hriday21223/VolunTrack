// Email strings for the new-sign-in alert (#886), in every email language.
// Merged into DICTIONARIES in emailStrings.js; English text is the key.
const K = [
  'New sign-in to your VolunTrack account',
  'Your VolunTrack account was just signed in to from {device}, on {when} (UTC).',
  "If this was you, you don't need to do anything.",
  'Not you? Sign out every device right away, then change your password.',
  'Sign out everywhere',
]
const T = {
  es: ['Nuevo inicio de sesión en tu cuenta de VolunTrack', 'Se acaba de iniciar sesión en tu cuenta de VolunTrack desde {device}, el {when} (UTC).', 'Si fuiste tú, no tienes que hacer nada.', '¿No fuiste tú? Cierra la sesión en todos los dispositivos ahora mismo y luego cambia tu contraseña.', 'Cerrar sesión en todas partes'],
  vi: ['Có đăng nhập mới vào tài khoản VolunTrack của bạn', 'Tài khoản VolunTrack của bạn vừa được đăng nhập từ {device}, lúc {when} (UTC).', 'Nếu đó là bạn, bạn không cần làm gì cả.', 'Không phải bạn? Hãy đăng xuất khỏi mọi thiết bị ngay, rồi đổi mật khẩu.', 'Đăng xuất khỏi mọi nơi'],
  zh: ['你的 VolunTrack 账号有新的登录', '你的 VolunTrack 账号刚刚在 {device} 上登录，时间为 {when}（UTC）。', '如果是你本人，无需任何操作。', '不是你？请立即退出所有设备，然后修改密码。', '退出所有设备'],
  hi: ['आपके VolunTrack खाते में नया साइन-इन', 'आपके VolunTrack खाते में अभी {device} से साइन इन किया गया, {when} (UTC) को।', 'अगर यह आप थे, तो आपको कुछ करने की ज़रूरत नहीं है।', 'आप नहीं थे? तुरंत हर डिवाइस से साइन आउट करें, फिर अपना पासवर्ड बदलें।', 'हर जगह से साइन आउट करें'],
  ar: ['تسجيل دخول جديد إلى حسابك في VolunTrack', 'تم تسجيل الدخول إلى حسابك في VolunTrack للتو من {device}، في {when} (UTC).', 'إن كنت أنت، فلا داعي لفعل أي شيء.', 'لست أنت؟ سجّل الخروج من كل الأجهزة فورًا، ثم غيّر كلمة المرور.', 'تسجيل الخروج من كل مكان'],
  pt: ['Novo acesso à sua conta do VolunTrack', 'Sua conta do VolunTrack acabou de ser acessada em {device}, em {when} (UTC).', 'Se foi você, não precisa fazer nada.', 'Não foi você? Saia de todos os dispositivos agora e depois troque sua senha.', 'Sair de todos os lugares'],
  fr: ['Nouvelle connexion à votre compte VolunTrack', 'Votre compte VolunTrack vient d’être utilisé pour une connexion depuis {device}, le {when} (UTC).', 'Si c’était vous, vous n’avez rien à faire.', 'Ce n’était pas vous ? Déconnectez tous les appareils tout de suite, puis changez votre mot de passe.', 'Se déconnecter partout'],
  bn: ['আপনার VolunTrack অ্যাকাউন্টে নতুন সাইন-ইন', 'আপনার VolunTrack অ্যাকাউন্টে এইমাত্র {device} থেকে সাইন ইন করা হয়েছে, {when} (UTC)-এ।', 'এটি আপনি হলে কিছুই করতে হবে না।', 'আপনি নন? এখনই সব ডিভাইস থেকে সাইন আউট করুন, তারপর পাসওয়ার্ড বদলান।', 'সব জায়গা থেকে সাইন আউট করুন'],
  ru: ['Новый вход в ваш аккаунт VolunTrack', 'В ваш аккаунт VolunTrack только что вошли с устройства {device}, {when} (UTC).', 'Если это были вы, ничего делать не нужно.', 'Это были не вы? Сразу выйдите со всех устройств, а затем смените пароль.', 'Выйти везде'],
  ja: ['VolunTrackアカウントへの新しいサインイン', 'あなたのVolunTrackアカウントに {device} から {when}（UTC）にサインインがありました。', 'ご本人であれば、何もする必要はありません。', '心当たりがない場合は、すぐにすべての端末からサインアウトし、パスワードを変更してください。', 'すべての端末からサインアウト'],
}

// Free-trial emails (#894).
const K2 = [
  'Your VolunTrack free trial ends on {date}',
  'Your free trial ends on {date}.',
  'After that, {name} goes back to the free club plan: up to 50 students, with every school feature.',
  'After that, your account is locked until payment is made. Pay before then to keep going without a break.',
  'Open VolunTrack',
  'Your VolunTrack free trial has ended',
  '{name} is back on the free club plan: up to 50 students, with every school feature. You can upgrade again any time.',
  'Your account is locked until payment is made. Sign in to VolunTrack to see how to pay.',
]
const T2 = {
  es: ['Tu prueba gratis de VolunTrack termina el {date}', 'Tu prueba gratis termina el {date}.', 'Después, {name} vuelve al plan de club gratis: hasta 50 estudiantes, con todas las funciones para escuelas.', 'Después, tu cuenta quedará bloqueada hasta que se haga el pago. Paga antes de esa fecha para seguir sin interrupciones.', 'Abrir VolunTrack', 'Tu prueba gratis de VolunTrack terminó', '{name} volvió al plan de club gratis: hasta 50 estudiantes, con todas las funciones para escuelas. Puedes mejorar de nuevo cuando quieras.', 'Tu cuenta está bloqueada hasta que se haga el pago. Inicia sesión en VolunTrack para ver cómo pagar.'],
  vi: ['Thời gian dùng thử miễn phí VolunTrack của bạn kết thúc vào {date}', 'Thời gian dùng thử miễn phí của bạn kết thúc vào {date}.', 'Sau đó, {name} sẽ trở lại gói câu lạc bộ miễn phí: tối đa 50 học sinh, có đủ mọi tính năng dành cho trường.', 'Sau đó, tài khoản của bạn sẽ bị khóa cho đến khi thanh toán. Hãy thanh toán trước ngày đó để không bị gián đoạn.', 'Mở VolunTrack', 'Thời gian dùng thử miễn phí VolunTrack của bạn đã kết thúc', '{name} đã trở lại gói câu lạc bộ miễn phí: tối đa 50 học sinh, có đủ mọi tính năng dành cho trường. Bạn có thể nâng cấp lại bất cứ lúc nào.', 'Tài khoản của bạn bị khóa cho đến khi thanh toán. Hãy đăng nhập VolunTrack để xem cách thanh toán.'],
  zh: ['你的 VolunTrack 免费试用将于 {date} 结束', '你的免费试用将于 {date} 结束。', '之后，{name} 将回到免费社团方案：最多 50 名学生，包含所有学校功能。', '之后，你的账号将被锁定，直到完成付款。请在此之前付款，以免中断。', '打开 VolunTrack', '你的 VolunTrack 免费试用已结束', '{name} 已回到免费社团方案：最多 50 名学生，包含所有学校功能。你可以随时再次升级。', '你的账号已被锁定，直到完成付款。请登录 VolunTrack 查看付款方式。'],
  hi: ['आपका VolunTrack मुफ़्त ट्रायल {date} को खत्म होगा', 'आपका मुफ़्त ट्रायल {date} को खत्म होगा।', 'उसके बाद, {name} फिर से मुफ़्त क्लब प्लान पर आ जाएगा: 50 छात्रों तक, स्कूल की हर सुविधा के साथ।', 'उसके बाद, भुगतान होने तक आपका खाता लॉक रहेगा। बिना रुकावट जारी रखने के लिए उससे पहले भुगतान करें।', 'VolunTrack खोलें', 'आपका VolunTrack मुफ़्त ट्रायल खत्म हो गया है', '{name} फिर से मुफ़्त क्लब प्लान पर है: 50 छात्रों तक, स्कूल की हर सुविधा के साथ। आप कभी भी फिर से अपग्रेड कर सकते हैं।', 'भुगतान होने तक आपका खाता लॉक है। भुगतान का तरीका देखने के लिए VolunTrack में साइन इन करें।'],
  ar: ['تنتهي فترة تجربتك المجانية في VolunTrack في {date}', 'تنتهي فترة تجربتك المجانية في {date}.', 'بعد ذلك، يعود {name} إلى خطة النادي المجانية: حتى 50 طالبًا، مع كل ميزات المدارس.', 'بعد ذلك، سيُقفل حسابك حتى يتم الدفع. ادفع قبل ذلك لتستمر دون انقطاع.', 'افتح VolunTrack', 'انتهت فترة تجربتك المجانية في VolunTrack', 'عاد {name} إلى خطة النادي المجانية: حتى 50 طالبًا، مع كل ميزات المدارس. يمكنك الترقية مرة أخرى في أي وقت.', 'حسابك مقفل حتى يتم الدفع. سجّل الدخول إلى VolunTrack لترى طريقة الدفع.'],
  pt: ['Seu teste grátis do VolunTrack termina em {date}', 'Seu teste grátis termina em {date}.', 'Depois disso, {name} volta para o plano de clube grátis: até 50 alunos, com todos os recursos para escolas.', 'Depois disso, sua conta fica bloqueada até o pagamento ser feito. Pague antes disso para continuar sem interrupção.', 'Abrir o VolunTrack', 'Seu teste grátis do VolunTrack terminou', '{name} voltou para o plano de clube grátis: até 50 alunos, com todos os recursos para escolas. Você pode mudar de plano de novo quando quiser.', 'Sua conta está bloqueada até o pagamento ser feito. Entre no VolunTrack para ver como pagar.'],
  fr: ['Votre essai gratuit de VolunTrack se termine le {date}', 'Votre essai gratuit se termine le {date}.', 'Ensuite, {name} repasse au plan club gratuit : jusqu’à 50 élèves, avec toutes les fonctionnalités pour les écoles.', 'Ensuite, votre compte sera bloqué jusqu’au paiement. Payez avant cette date pour continuer sans interruption.', 'Ouvrir VolunTrack', 'Votre essai gratuit de VolunTrack est terminé', '{name} est repassé au plan club gratuit : jusqu’à 50 élèves, avec toutes les fonctionnalités pour les écoles. Vous pouvez repasser au plan école à tout moment.', 'Votre compte est bloqué jusqu’au paiement. Connectez-vous à VolunTrack pour voir comment payer.'],
  bn: ['আপনার VolunTrack বিনামূল্যে ট্রায়াল {date} তারিখে শেষ হবে', 'আপনার বিনামূল্যে ট্রায়াল {date} তারিখে শেষ হবে।', 'এরপর {name} আবার বিনামূল্যে ক্লাব প্ল্যানে ফিরে যাবে: সর্বোচ্চ ৫০ জন শিক্ষার্থী, স্কুলের সব সুবিধাসহ।', 'এরপর পেমেন্ট না হওয়া পর্যন্ত আপনার অ্যাকাউন্ট লক থাকবে। বিরতি ছাড়া চালিয়ে যেতে তার আগেই পেমেন্ট করুন।', 'VolunTrack খুলুন', 'আপনার VolunTrack বিনামূল্যে ট্রায়াল শেষ হয়েছে', '{name} আবার বিনামূল্যে ক্লাব প্ল্যানে ফিরেছে: সর্বোচ্চ ৫০ জন শিক্ষার্থী, স্কুলের সব সুবিধাসহ। আপনি যেকোনো সময় আবার আপগ্রেড করতে পারেন।', 'পেমেন্ট না হওয়া পর্যন্ত আপনার অ্যাকাউন্ট লক আছে। কীভাবে পেমেন্ট করবেন দেখতে VolunTrack-এ সাইন ইন করুন।'],
  ru: ['Бесплатный период VolunTrack заканчивается {date}', 'Ваш бесплатный период заканчивается {date}.', 'После этого {name} вернётся на бесплатный тариф для клуба: до 50 учеников и все функции для школ.', 'После этого аккаунт будет заблокирован до оплаты. Оплатите заранее, чтобы работать без перерыва.', 'Открыть VolunTrack', 'Бесплатный период VolunTrack закончился', '{name} снова на бесплатном тарифе для клуба: до 50 учеников и все функции для школ. Перейти на тариф для школы можно в любое время.', 'Аккаунт заблокирован до оплаты. Войдите в VolunTrack, чтобы узнать, как оплатить.'],
  ja: ['VolunTrack の無料トライアルは {date} に終了します', '無料トライアルは {date} に終了します。', 'その後、{name} は無料のクラブプランに戻ります（生徒 50 人まで、学校向けの機能はすべて利用可能）。', 'その後、お支払いが完了するまでアカウントはロックされます。中断なく使い続けるには、それまでにお支払いください。', 'VolunTrack を開く', 'VolunTrack の無料トライアルが終了しました', '{name} は無料のクラブプランに戻りました（生徒 50 人まで、学校向けの機能はすべて利用可能）。いつでも再びアップグレードできます。', 'お支払いが完了するまでアカウントはロックされています。VolunTrack にサインインしてお支払い方法をご確認ください。'],
}
// Signing up for an opportunity without an account (Nov 27).
const K3 = ["Confirm your spot: {title}", "You signed up for {title} on {date} without an account. Open the link below and press Confirm to hold your spot. Your volunteer badge, with the QR code to show at check-in, is on the same page.", "Confirm my spot", "The link works until the event is over. If you didn’t sign up, ignore this email and nothing happens.", "Want your hours tracked and signed? Create a free VolunTrack account with this email address."]
const T3 = {
 "es": [
  "Confirma tu lugar: {title}",
  "Te inscribiste en {title} el {date} sin una cuenta. Abre el enlace de abajo y pulsa Confirmar para guardar tu lugar. Tu credencial de voluntario, con el código QR para el registro de llegada, está en la misma página.",
  "Confirmar mi lugar",
  "El enlace funciona hasta que termine el evento. Si no te inscribiste, ignora este correo y no pasará nada.",
  "¿Quieres que tus horas se registren y se firmen? Crea una cuenta gratuita de VolunTrack con este correo."
 ],
 "vi": [
  "Xác nhận chỗ của bạn: {title}",
  "Bạn đã đăng ký {title} vào {date} mà không cần tài khoản. Mở liên kết bên dưới và nhấn Xác nhận để giữ chỗ. Thẻ tình nguyện viên của bạn, có mã QR để xuất trình khi điểm danh, nằm trên cùng trang.",
  "Xác nhận chỗ của tôi",
  "Liên kết dùng được đến khi sự kiện kết thúc. Nếu bạn không đăng ký, hãy bỏ qua email này và sẽ không có gì xảy ra.",
  "Muốn giờ của bạn được ghi và ký xác nhận? Hãy tạo tài khoản VolunTrack miễn phí bằng địa chỉ email này."
 ],
 "zh": [
  "确认你的名额：{title}",
  "你在未注册账户的情况下报名了 {date} 的 {title}。打开下面的链接并点击“确认”即可保留名额。你的志愿者徽章（签到时出示的二维码）也在同一页面。",
  "确认我的名额",
  "链接在活动结束前有效。如果不是你报名的，请忽略这封邮件，不会有任何影响。",
  "想记录并签核你的时长？用这个邮箱地址创建一个免费的 VolunTrack 账户。"
 ],
 "hi": [
  "अपनी जगह पक्की करें: {title}",
  "आपने बिना खाते के {date} को {title} के लिए साइन अप किया। अपनी जगह पक्की करने के लिए नीचे दिया लिंक खोलें और पुष्टि करें दबाएँ। चेक-इन पर दिखाने वाले QR कोड के साथ आपका स्वयंसेवक बैज उसी पेज पर है।",
  "मेरी जगह पक्की करें",
  "लिंक कार्यक्रम खत्म होने तक काम करता है। अगर आपने साइन अप नहीं किया, तो यह ईमेल अनदेखा करें, कुछ नहीं होगा।",
  "अपने घंटे दर्ज और हस्ताक्षरित करवाना चाहते हैं? इसी ईमेल पते से मुफ़्त VolunTrack खाता बनाएँ।"
 ],
 "ar": [
  "أكّد مكانك: {title}",
  "سجّلت في {title} بتاريخ {date} دون حساب. افتح الرابط أدناه واضغط «تأكيد» لحجز مكانك. شارة المتطوع الخاصة بك، مع رمز QR لإظهاره عند الحضور، موجودة في الصفحة نفسها.",
  "أكّد مكاني",
  "يعمل الرابط حتى انتهاء الفعالية. إن لم تسجّل، فتجاهل هذه الرسالة ولن يحدث شيء.",
  "تريد تسجيل ساعاتك وتوقيعها؟ أنشئ حسابًا مجانيًا في VolunTrack بعنوان البريد هذا."
 ],
 "pt": [
  "Confirme sua vaga: {title}",
  "Você se inscreveu em {title} em {date} sem uma conta. Abra o link abaixo e toque em Confirmar para garantir sua vaga. Seu crachá de voluntário, com o código QR para mostrar na chegada, está na mesma página.",
  "Confirmar minha vaga",
  "O link funciona até o evento terminar. Se não foi você que se inscreveu, ignore este e-mail e nada acontece.",
  "Quer suas horas registradas e assinadas? Crie uma conta grátis no VolunTrack com este e-mail."
 ],
 "fr": [
  "Confirme ta place : {title}",
  "Tu t’es inscrit(e) à {title} le {date} sans compte. Ouvre le lien ci-dessous et appuie sur Confirmer pour garder ta place. Ton badge de bénévole, avec le code QR à montrer à l’arrivée, est sur la même page.",
  "Confirmer ma place",
  "Le lien fonctionne jusqu’à la fin de l’événement. Si tu ne t’es pas inscrit(e), ignore cet e-mail et rien ne se passera.",
  "Tu veux que tes heures soient suivies et signées ? Crée un compte VolunTrack gratuit avec cette adresse e-mail."
 ],
 "bn": [
  "আপনার জায়গা নিশ্চিত করুন: {title}",
  "আপনি অ্যাকাউন্ট ছাড়াই {date} তারিখে {title}-এ সাইন আপ করেছেন। জায়গা ধরে রাখতে নিচের লিংক খুলে নিশ্চিত করুন চাপুন। চেক-ইনে দেখানোর QR কোডসহ আপনার স্বেচ্ছাসেবক ব্যাজ একই পাতায় আছে।",
  "আমার জায়গা নিশ্চিত করুন",
  "লিংকটি ইভেন্ট শেষ হওয়া পর্যন্ত কাজ করে। আপনি সাইন আপ না করে থাকলে এই ইমেলটি উপেক্ষা করুন, কিছুই হবে না।",
  "আপনার ঘণ্টা লেখা ও স্বাক্ষর করাতে চান? এই ইমেল ঠিকানা দিয়ে একটি ফ্রি VolunTrack অ্যাকাউন্ট খুলুন।"
 ],
 "ru": [
  "Подтвердите место: {title}",
  "Вы записались на «{title}» ({date}) без аккаунта. Откройте ссылку ниже и нажмите «Подтвердить», чтобы закрепить место. Ваш бейдж волонтёра с QR-кодом для отметки на входе — на той же странице.",
  "Подтвердить место",
  "Ссылка работает до конца мероприятия. Если вы не записывались, просто проигнорируйте это письмо.",
  "Хотите, чтобы ваши часы учитывались и подписывались? Создайте бесплатный аккаунт VolunTrack на этот адрес."
 ],
 "ja": [
  "参加を確定してください：{title}",
  "アカウントなしで {date} の「{title}」に申し込みました。下のリンクを開いて「確定」を押すと参加枠が確保されます。受付で見せる QR コード付きのボランティアバッジも同じページにあります。",
  "参加を確定する",
  "リンクはイベント終了まで使えます。申し込んだ覚えがない場合は、このメールを無視してください。何も起こりません。",
  "時間を記録して署名してもらいたい場合は、このメールアドレスで無料の VolunTrack アカウントを作成してください。"
 ]
}
// The certificate emailed after the event to someone without an account.
const K4 = ["Your certificate of service: {title}", "Certificate of Service", "This certifies that", "volunteered {hours} hours at {title} on {date}.", "Organizer", "Thank you for volunteering! Create a free VolunTrack account with this email address to keep all your hours in one place."]
const T4 = {
 "es": [
  "Tu certificado de servicio: {title}",
  "Certificado de servicio",
  "Se certifica que",
  "hizo {hours} horas de voluntariado en {title} el {date}.",
  "Organizador",
  "¡Gracias por tu voluntariado! Crea una cuenta gratuita de VolunTrack con este correo para tener todas tus horas en un solo lugar."
 ],
 "vi": [
  "Giấy chứng nhận phục vụ của bạn: {title}",
  "Giấy chứng nhận phục vụ",
  "Chứng nhận rằng",
  "đã tình nguyện {hours} giờ tại {title} vào {date}.",
  "Người tổ chức",
  "Cảm ơn bạn đã tình nguyện! Hãy tạo tài khoản VolunTrack miễn phí bằng email này để giữ mọi giờ của bạn ở một nơi."
 ],
 "zh": [
  "你的服务证书：{title}",
  "服务证书",
  "兹证明",
  "于 {date} 在 {title} 志愿服务 {hours} 小时。",
  "组织者",
  "感谢你的志愿服务！用这个邮箱地址创建免费 VolunTrack 账户，把所有时长集中在一处。"
 ],
 "hi": [
  "आपका सेवा प्रमाणपत्र: {title}",
  "सेवा प्रमाणपत्र",
  "यह प्रमाणित किया जाता है कि",
  "ने {date} को {title} में {hours} घंटे स्वयंसेवा की।",
  "आयोजक",
  "स्वयंसेवा के लिए धन्यवाद! अपने सारे घंटे एक जगह रखने के लिए इसी ईमेल पते से मुफ़्त VolunTrack खाता बनाएँ।"
 ],
 "ar": [
  "شهادة الخدمة الخاصة بك: {title}",
  "شهادة خدمة",
  "نشهد بأن",
  "تطوّع {hours} ساعة في {title} بتاريخ {date}.",
  "المنظّم",
  "شكرًا لتطوعك! أنشئ حسابًا مجانيًا في VolunTrack بعنوان البريد هذا لتحتفظ بكل ساعاتك في مكان واحد."
 ],
 "pt": [
  "Seu certificado de serviço: {title}",
  "Certificado de serviço",
  "Certificamos que",
  "fez {hours} horas de voluntariado em {title} em {date}.",
  "Organizador",
  "Obrigado pelo voluntariado! Crie uma conta grátis no VolunTrack com este e-mail para manter todas as suas horas em um só lugar."
 ],
 "fr": [
  "Ton certificat de bénévolat : {title}",
  "Certificat de bénévolat",
  "Nous certifions que",
  "a fait {hours} heures de bénévolat à {title} le {date}.",
  "Organisateur",
  "Merci pour ton bénévolat ! Crée un compte VolunTrack gratuit avec cette adresse e-mail pour garder toutes tes heures au même endroit."
 ],
 "bn": [
  "আপনার সেবার সার্টিফিকেট: {title}",
  "সেবার সার্টিফিকেট",
  "এই মর্মে প্রত্যয়ন করা হচ্ছে যে",
  "{date} তারিখে {title}-এ {hours} ঘণ্টা স্বেচ্ছাসেবা করেছেন।",
  "আয়োজক",
  "স্বেচ্ছাসেবার জন্য ধন্যবাদ! সব ঘণ্টা এক জায়গায় রাখতে এই ইমেল ঠিকানা দিয়ে একটি ফ্রি VolunTrack অ্যাকাউন্ট খুলুন।"
 ],
 "ru": [
  "Ваш сертификат волонтёра: {title}",
  "Сертификат волонтёра",
  "Настоящим подтверждается, что",
  "отработал(а) волонтёром {hours} ч на мероприятии «{title}» {date}.",
  "Организатор",
  "Спасибо за помощь! Создайте бесплатный аккаунт VolunTrack на этот адрес, чтобы хранить все свои часы в одном месте."
 ],
 "ja": [
  "奉仕活動の修了証：{title}",
  "奉仕活動修了証",
  "以下の者は",
  "{date} に「{title}」で {hours} 時間のボランティア活動を行ったことを証明します。",
  "主催者",
  "ボランティアへのご参加ありがとうございました！このメールアドレスで無料の VolunTrack アカウントを作れば、すべての時間を一か所で管理できます。"
 ]
}
const K5 = ["Time in {in} · Time out {out}", "Your signed service record, with the event, date, time in, time out and hours, is attached as a PDF."]
const T5 = {
 "es": [
  "Entrada {in} · Salida {out}",
  "Tu registro de servicio firmado, con el evento, la fecha, la hora de entrada, la de salida y las horas, va adjunto en PDF."
 ],
 "vi": [
  "Giờ vào {in} · Giờ ra {out}",
  "Bản ghi phục vụ đã ký của bạn, gồm sự kiện, ngày, giờ vào, giờ ra và số giờ, được đính kèm dưới dạng PDF."
 ],
 "zh": [
  "签到 {in} · 签退 {out}",
  "附件为你已签名的服务记录 PDF，包括活动、日期、签到时间、签退时间和时长。"
 ],
 "hi": [
  "आने का समय {in} · जाने का समय {out}",
  "आपका हस्ताक्षरित सेवा रिकॉर्ड, कार्यक्रम, तारीख, आने-जाने के समय और घंटों के साथ, PDF के रूप में संलग्न है।"
 ],
 "ar": [
  "الحضور {in} · الانصراف {out}",
  "سجل خدمتك الموقّع، مع الفعالية والتاريخ ووقت الحضور والانصراف والساعات، مرفق بصيغة PDF."
 ],
 "pt": [
  "Entrada {in} · Saída {out}",
  "Seu registro de serviço assinado, com o evento, a data, os horários de entrada e saída e as horas, está anexado em PDF."
 ],
 "fr": [
  "Arrivée {in} · Départ {out}",
  "Ton relevé de bénévolat signé, avec l’événement, la date, l’heure d’arrivée, l’heure de départ et les heures, est joint en PDF."
 ],
 "bn": [
  "আসার সময় {in} · যাওয়ার সময় {out}",
  "ইভেন্ট, তারিখ, আসা-যাওয়ার সময় ও ঘণ্টাসহ আপনার স্বাক্ষরিত সেবার রেকর্ড PDF হিসেবে সংযুক্ত আছে।"
 ],
 "ru": [
  "Приход {in} · Уход {out}",
  "Подписанная запись о волонтёрской работе — мероприятие, дата, время прихода и ухода, часы — во вложении в PDF."
 ],
 "ja": [
  "開始 {in} ・ 終了 {out}",
  "イベント、日付、開始・終了時刻、時間を記載した署名済みの活動記録を PDF で添付しています。"
 ]
}
const K6 = ["Your certificate and your signed service record (with the event, date, time in, time out and hours) are attached as PDFs to download and print."]
const T6 = {
 "es": [
  "Tu certificado y tu registro de servicio firmado (con el evento, la fecha, la hora de entrada, la de salida y las horas) van adjuntos en PDF para descargar e imprimir."
 ],
 "vi": [
  "Giấy chứng nhận và bản ghi phục vụ đã ký của bạn (gồm sự kiện, ngày, giờ vào, giờ ra và số giờ) được đính kèm dưới dạng PDF để tải xuống và in."
 ],
 "zh": [
  "附件为你的证书和已签名的服务记录 PDF（包括活动、日期、签到和签退时间及时长），可下载和打印。"
 ],
 "hi": [
  "आपका प्रमाणपत्र और हस्ताक्षरित सेवा रिकॉर्ड (कार्यक्रम, तारीख, आने-जाने के समय और घंटों के साथ) डाउनलोड और प्रिंट करने के लिए PDF के रूप में संलग्न हैं।"
 ],
 "ar": [
  "شهادتك وسجل خدمتك الموقّع (مع الفعالية والتاريخ ووقت الحضور والانصراف والساعات) مرفقان بصيغة PDF للتنزيل والطباعة."
 ],
 "pt": [
  "Seu certificado e seu registro de serviço assinado (com o evento, a data, os horários de entrada e saída e as horas) estão anexados em PDF para baixar e imprimir."
 ],
 "fr": [
  "Ton certificat et ton relevé de bénévolat signé (avec l’événement, la date, l’heure d’arrivée, l’heure de départ et les heures) sont joints en PDF à télécharger et imprimer."
 ],
 "bn": [
  "আপনার সার্টিফিকেট ও স্বাক্ষরিত সেবার রেকর্ড (ইভেন্ট, তারিখ, আসা-যাওয়ার সময় ও ঘণ্টাসহ) ডাউনলোড ও প্রিন্টের জন্য PDF হিসেবে সংযুক্ত আছে।"
 ],
 "ru": [
  "Ваш сертификат и подписанная запись о работе (мероприятие, дата, время прихода и ухода, часы) во вложении в PDF — их можно скачать и распечатать."
 ],
 "ja": [
  "修了証と署名済みの活動記録（イベント、日付、開始・終了時刻、時間）を PDF で添付しています。ダウンロードして印刷できます。"
 ]
}
const K7 = ["To join the online meeting, open your join page in VolunTrack: {link} The Join button appears 10 minutes before the start, and joining checks you in."]
const T7 = {
 "es": [
  "Para unirte a la reunión en línea, abre tu página para unirte en VolunTrack: {link} El botón Unirme aparece 10 minutos antes del inicio, y al unirte quedas registrado."
 ],
 "vi": [
  "Để tham gia cuộc họp trực tuyến, hãy mở trang tham gia của bạn trong VolunTrack: {link} Nút Tham gia xuất hiện 10 phút trước khi bắt đầu, và khi tham gia bạn sẽ được điểm danh."
 ],
 "zh": [
  "要参加线上会议，请在 VolunTrack 中打开你的加入页面：{link} “加入”按钮会在开始前 10 分钟出现，加入即完成签到。"
 ],
 "hi": [
  "ऑनलाइन मीटिंग में शामिल होने के लिए VolunTrack में अपना जॉइन पेज खोलें: {link} जॉइन बटन शुरू होने से 10 मिनट पहले दिखता है, और जॉइन करते ही आपकी हाज़िरी लग जाती है।"
 ],
 "ar": [
  "للانضمام إلى الاجتماع عبر الإنترنت، افتح صفحة الانضمام الخاصة بك في VolunTrack: {link} يظهر زر الانضمام قبل البدء بعشر دقائق، والانضمام يسجّل حضورك."
 ],
 "pt": [
  "Para entrar na reunião online, abra sua página de entrada no VolunTrack: {link} O botão Entrar aparece 10 minutos antes do início, e ao entrar sua presença é registrada."
 ],
 "fr": [
  "Pour rejoindre la réunion en ligne, ouvre ta page pour rejoindre dans VolunTrack : {link} Le bouton Rejoindre apparaît 10 minutes avant le début, et rejoindre enregistre ta présence."
 ],
 "bn": [
  "অনলাইন মিটিংয়ে যোগ দিতে VolunTrack-এ আপনার জয়েন পেজ খুলুন: {link} শুরু হওয়ার ১০ মিনিট আগে জয়েন বোতাম দেখা যাবে, আর যোগ দিলেই আপনার উপস্থিতি নথিভুক্ত হবে।"
 ],
 "ru": [
  "Чтобы подключиться к онлайн-встрече, откройте свою страницу входа в VolunTrack: {link} Кнопка «Подключиться» появится за 10 минут до начала, и подключение отметит вас как пришедшего."
 ],
 "ja": [
  "オンラインミーティングに参加するには、VolunTrack の参加ページを開いてください：{link} 「参加する」ボタンは開始の10分前に表示され、参加するとチェックインされます。"
 ]
}
// Inactive accounts (#1170).
const K8 = [
  'Your VolunTrack account will be marked inactive on {date}',
  'Nobody has signed in to your VolunTrack account ({email}) for a long time.',
  'If nobody signs in by {date}, it will be marked inactive. After that, to use it again you’ll need to contact us, or your school if you’re linked to one, to make it active. Nothing in it is deleted.',
  'To keep it active, just sign in before then.',
  'Sign in to VolunTrack',
  'Your VolunTrack account is active again',
  'Your VolunTrack account is active again. You can sign in as usual.',
]
const T8 = {
  es: ['Tu cuenta de VolunTrack se marcará como inactiva el {date}', 'Hace mucho tiempo que nadie inicia sesión en tu cuenta de VolunTrack ({email}).', 'Si nadie inicia sesión antes del {date}, se marcará como inactiva. Después, para volver a usarla tendrás que contactarnos a nosotros, o a tu escuela si estás vinculado a una, para que la activemos. No se borra nada.', 'Para mantenerla activa, solo inicia sesión antes de esa fecha.', 'Iniciar sesión en VolunTrack', 'Tu cuenta de VolunTrack está activa de nuevo', 'Tu cuenta de VolunTrack está activa de nuevo. Puedes iniciar sesión como siempre.'],
  vi: ['Tài khoản VolunTrack của bạn sẽ bị đánh dấu là không hoạt động vào {date}', 'Đã lâu không có ai đăng nhập vào tài khoản VolunTrack của bạn ({email}).', 'Nếu không ai đăng nhập trước {date}, tài khoản sẽ bị đánh dấu là không hoạt động. Sau đó, để dùng lại, bạn cần liên hệ với chúng tôi, hoặc trường của bạn nếu bạn đã liên kết với một trường, để kích hoạt lại. Không có gì bị xóa.', 'Để giữ tài khoản hoạt động, chỉ cần đăng nhập trước ngày đó.', 'Đăng nhập VolunTrack', 'Tài khoản VolunTrack của bạn đã hoạt động trở lại', 'Tài khoản VolunTrack của bạn đã hoạt động trở lại. Bạn có thể đăng nhập như bình thường.'],
  zh: ['你的 VolunTrack 账号将于 {date} 被标记为不活跃', '你的 VolunTrack 账号（{email}）已经很久没有人登录了。', '如果在 {date} 之前没有人登录，账号将被标记为不活跃。之后如需再次使用，你需要联系我们，或联系你关联的学校，来重新启用它。账号里的内容都不会被删除。', '要保持账号活跃，只需在那之前登录一次。', '登录 VolunTrack', '你的 VolunTrack 账号已重新启用', '你的 VolunTrack 账号已重新启用，你可以像往常一样登录。'],
  hi: ['आपका VolunTrack खाता {date} को निष्क्रिय चिह्नित किया जाएगा', 'आपके VolunTrack खाते ({email}) में काफ़ी समय से किसी ने साइन इन नहीं किया है।', 'अगर {date} तक कोई साइन इन नहीं करता, तो इसे निष्क्रिय चिह्नित कर दिया जाएगा। उसके बाद इसे फिर से इस्तेमाल करने के लिए आपको हमसे, या अगर आप किसी स्कूल से जुड़े हैं तो अपने स्कूल से, इसे सक्रिय करवाना होगा। इसमें से कुछ भी मिटाया नहीं जाता।', 'इसे सक्रिय रखने के लिए, बस उससे पहले साइन इन करें।', 'VolunTrack में साइन इन करें', 'आपका VolunTrack खाता फिर से सक्रिय है', 'आपका VolunTrack खाता फिर से सक्रिय है। आप हमेशा की तरह साइन इन कर सकते हैं।'],
  ar: ['سيتم وضع علامة "غير نشط" على حسابك في VolunTrack في {date}', 'لم يسجّل أحد الدخول إلى حسابك في VolunTrack ({email}) منذ وقت طويل.', 'إذا لم يسجّل أحد الدخول قبل {date}، فسيتم وضع علامة "غير نشط" عليه. بعد ذلك، لاستخدامه مرة أخرى ستحتاج إلى التواصل معنا، أو مع مدرستك إن كنت مرتبطًا بها، لإعادة تفعيله. لن يُحذف أي شيء منه.', 'لإبقائه نشطًا، يكفي أن تسجّل الدخول قبل ذلك التاريخ.', 'تسجيل الدخول إلى VolunTrack', 'حسابك في VolunTrack نشط مرة أخرى', 'حسابك في VolunTrack نشط مرة أخرى. يمكنك تسجيل الدخول كالمعتاد.'],
  pt: ['Sua conta do VolunTrack será marcada como inativa em {date}', 'Faz muito tempo que ninguém entra na sua conta do VolunTrack ({email}).', 'Se ninguém entrar até {date}, ela será marcada como inativa. Depois disso, para usá-la de novo você precisará falar conosco, ou com sua escola se estiver vinculado a uma, para reativá-la. Nada nela é apagado.', 'Para mantê-la ativa, basta entrar antes dessa data.', 'Entrar no VolunTrack', 'Sua conta do VolunTrack está ativa de novo', 'Sua conta do VolunTrack está ativa de novo. Você pode entrar normalmente.'],
  fr: ['Votre compte VolunTrack sera marqué comme inactif le {date}', 'Personne ne s’est connecté à votre compte VolunTrack ({email}) depuis longtemps.', 'Si personne ne se connecte d’ici le {date}, il sera marqué comme inactif. Ensuite, pour l’utiliser à nouveau, vous devrez nous contacter, ou contacter votre école si vous y êtes rattaché, pour le réactiver. Rien n’y est supprimé.', 'Pour le garder actif, il suffit de vous connecter avant cette date.', 'Se connecter à VolunTrack', 'Votre compte VolunTrack est de nouveau actif', 'Votre compte VolunTrack est de nouveau actif. Vous pouvez vous connecter comme d’habitude.'],
  bn: ['আপনার VolunTrack অ্যাকাউন্ট {date} তারিখে নিষ্ক্রিয় হিসেবে চিহ্নিত হবে', 'অনেক দিন ধরে কেউ আপনার VolunTrack অ্যাকাউন্টে ({email}) সাইন ইন করেনি।', '{date}-এর মধ্যে কেউ সাইন ইন না করলে এটি নিষ্ক্রিয় হিসেবে চিহ্নিত হবে। তারপর আবার ব্যবহার করতে আপনাকে আমাদের সঙ্গে, বা কোনো স্কুলের সঙ্গে যুক্ত থাকলে আপনার স্কুলের সঙ্গে, যোগাযোগ করে এটি সক্রিয় করাতে হবে। এর কিছুই মুছে ফেলা হয় না।', 'এটি সক্রিয় রাখতে, শুধু তার আগে একবার সাইন ইন করুন।', 'VolunTrack-এ সাইন ইন করুন', 'আপনার VolunTrack অ্যাকাউন্ট আবার সক্রিয়', 'আপনার VolunTrack অ্যাকাউন্ট আবার সক্রিয়। আপনি আগের মতোই সাইন ইন করতে পারেন।'],
  ru: ['Ваш аккаунт VolunTrack будет отмечен как неактивный {date}', 'В ваш аккаунт VolunTrack ({email}) уже долго никто не входил.', 'Если до {date} никто не войдёт, аккаунт будет отмечен как неактивный. После этого, чтобы снова им пользоваться, нужно будет связаться с нами или с вашей школой, если вы к ней привязаны, чтобы его снова включили. Ничего из него не удаляется.', 'Чтобы аккаунт остался активным, просто войдите до этой даты.', 'Войти в VolunTrack', 'Ваш аккаунт VolunTrack снова активен', 'Ваш аккаунт VolunTrack снова активен. Вы можете входить как обычно.'],
  ja: ['あなたのVolunTrackアカウントは{date}に休止中になります', 'あなたのVolunTrackアカウント（{email}）には長い間サインインがありません。', '{date}までにサインインがない場合、アカウントは休止中になります。その後もう一度使うには、私たちか、学校とつながっている場合はその学校に連絡して、有効に戻してもらう必要があります。中のデータは削除されません。', 'アカウントを有効なままにするには、それまでにサインインするだけで大丈夫です。', 'VolunTrackにサインイン', 'あなたのVolunTrackアカウントは再び有効になりました', 'あなたのVolunTrackアカウントは再び有効になりました。いつも通りサインインできます。'],
}
// The PIN to make an inactive account active again (#1172).
const K9 = [
  'Your PIN to make your VolunTrack account active',
  '{who} is helping you make your VolunTrack account active again. Tell them this PIN:',
  'It works for 30 minutes. If you didn’t ask for this, don’t share it; your account stays inactive.',
]
const T9 = {
  es: ['Tu PIN para activar tu cuenta de VolunTrack', '{who} te está ayudando a activar de nuevo tu cuenta de VolunTrack. Dile este PIN:', 'Funciona durante 30 minutos. Si no lo pediste, no lo compartas; tu cuenta seguirá inactiva.'],
  vi: ['Mã PIN để kích hoạt lại tài khoản VolunTrack của bạn', '{who} đang giúp bạn kích hoạt lại tài khoản VolunTrack. Hãy đọc cho họ mã PIN này:', 'Mã có hiệu lực trong 30 phút. Nếu bạn không yêu cầu, đừng chia sẻ; tài khoản của bạn vẫn không hoạt động.'],
  zh: ['用于重新启用 VolunTrack 账号的 PIN', '{who} 正在帮你重新启用 VolunTrack 账号。请把这个 PIN 告诉对方：', '30 分钟内有效。如果不是你要求的，请不要告诉别人；你的账号会保持不活跃。'],
  hi: ['आपका VolunTrack खाता सक्रिय करने के लिए PIN', '{who} आपका VolunTrack खाता फिर से सक्रिय करने में आपकी मदद कर रहे हैं। उन्हें यह PIN बताएँ:', 'यह 30 मिनट तक काम करता है। अगर आपने यह नहीं माँगा, तो इसे किसी को न बताएँ; आपका खाता निष्क्रिय रहेगा।'],
  ar: ['رمز PIN لإعادة تفعيل حسابك في VolunTrack', '{who} يساعدك على إعادة تفعيل حسابك في VolunTrack. أخبرهم بهذا الرمز:', 'يعمل لمدة 30 دقيقة. إذا لم تطلب ذلك، فلا تشاركه؛ سيبقى حسابك غير نشط.'],
  pt: ['Seu PIN para reativar sua conta do VolunTrack', '{who} está ajudando você a reativar sua conta do VolunTrack. Diga este PIN a eles:', 'Ele vale por 30 minutos. Se você não pediu isso, não compartilhe; sua conta continua inativa.'],
  fr: ['Votre code PIN pour réactiver votre compte VolunTrack', '{who} vous aide à réactiver votre compte VolunTrack. Donnez-leur ce code PIN :', 'Il est valable 30 minutes. Si vous ne l’avez pas demandé, ne le partagez pas ; votre compte reste inactif.'],
  bn: ['আপনার VolunTrack অ্যাকাউন্ট সক্রিয় করার PIN', '{who} আপনার VolunTrack অ্যাকাউন্ট আবার সক্রিয় করতে সাহায্য করছে। তাদের এই PIN বলুন:', 'এটি ৩০ মিনিট কাজ করবে। আপনি না চাইলে কাউকে বলবেন না; আপনার অ্যাকাউন্ট নিষ্ক্রিয় থাকবে।'],
  ru: ['PIN-код, чтобы снова включить аккаунт VolunTrack', '{who} помогает вам снова включить аккаунт VolunTrack. Назовите им этот PIN-код:', 'Он действует 30 минут. Если вы этого не просили, никому его не сообщайте; аккаунт останется неактивным.'],
  ja: ['VolunTrackアカウントを有効にするためのPIN', '{who}があなたのVolunTrackアカウントを再び有効にするお手伝いをしています。このPINを伝えてください：', '30分間有効です。心当たりがない場合は誰にも伝えないでください。アカウントは休止中のままです。'],
}
// Quick check-in code (#1210).
const K10 = ["Your check-in code: {code}", "Type this code to check in to {title}:", "It works for 10 minutes. If you aren’t at this event, ignore this email and nothing happens."]
const T10 = {
 "es": [
  "Tu código de llegada: {code}",
  "Escribe este código para registrar tu llegada a {title}:",
  "Funciona durante 10 minutos. Si no estás en este evento, ignora este correo y no pasará nada."
 ],
 "vi": [
  "Mã điểm danh của bạn: {code}",
  "Nhập mã này để điểm danh vào {title}:",
  "Mã có hiệu lực trong 10 phút. Nếu bạn không ở sự kiện này, hãy bỏ qua email này và sẽ không có gì xảy ra."
 ],
 "zh": [
  "你的签到码：{code}",
  "输入此代码即可签到 {title}：",
  "10 分钟内有效。如果你不在这个活动现场，请忽略这封邮件，不会有任何影响。"
 ],
 "hi": [
  "आपका चेक-इन कोड: {code}",
  "{title} में चेक-इन करने के लिए यह कोड लिखें:",
  "यह 10 मिनट तक काम करता है। अगर आप इस कार्यक्रम में नहीं हैं, तो यह ईमेल अनदेखा करें, कुछ नहीं होगा।"
 ],
 "ar": [
  "رمز تسجيل حضورك: {code}",
  "اكتب هذا الرمز لتسجيل حضورك في {title}:",
  "يعمل لمدة 10 دقائق. إذا لم تكن في هذه الفعالية، فتجاهل هذه الرسالة ولن يحدث شيء."
 ],
 "pt": [
  "Seu código de check-in: {code}",
  "Digite este código para fazer check-in em {title}:",
  "Ele vale por 10 minutos. Se você não está neste evento, ignore este e-mail e nada acontece."
 ],
 "fr": [
  "Ton code de pointage : {code}",
  "Tape ce code pour pointer ton arrivée à {title} :",
  "Il est valable 10 minutes. Si tu n’es pas à cet événement, ignore cet e-mail : rien ne se passera."
 ],
 "bn": [
  "তোমার চেক-ইন কোড: {code}",
  "{title}-এ চেক-ইন করতে এই কোডটি লেখো:",
  "এটি ১০ মিনিট কাজ করবে। তুমি এই অনুষ্ঠানে না থাকলে ইমেলটি উপেক্ষা করো, কিছুই হবে না।"
 ],
 "ru": [
  "Твой код для отметки: {code}",
  "Введи этот код, чтобы отметиться на «{title}»:",
  "Код действует 10 минут. Если ты не на этом мероприятии, просто проигнорируй письмо."
 ],
 "ja": [
  "チェックインコード：{code}",
  "{title} にチェックインするには、このコードを入力してください：",
  "10分間有効です。このイベントに参加していない場合は、このメールを無視してください。何も起こりません。"
 ]
}

// Security-change notices (#1402).
const K11 = ["Security change on your VolunTrack account", "Your password was changed.", "Two-step sign-in with an authenticator app was turned off.", "Sign-in codes by email were turned off.", "A new passkey was added to your account.", "This happened on {when} (UTC).", "Not you? Reset your password right away, then contact us.", "Reset my password"]
const T11 = {
 "es": [
  "Cambio de seguridad en tu cuenta de VolunTrack",
  "Se cambió tu contraseña.",
  "Se desactivó el inicio de sesión en dos pasos con una app de autenticación.",
  "Se desactivaron los códigos de inicio de sesión por correo.",
  "Se agregó una nueva llave de acceso a tu cuenta.",
  "Esto pasó el {when} (UTC).",
  "¿No fuiste tú? Restablece tu contraseña ahora mismo y luego contáctanos.",
  "Restablecer mi contraseña"
 ],
 "vi": [
  "Thay đổi bảo mật trên tài khoản VolunTrack của bạn",
  "Mật khẩu của bạn đã được thay đổi.",
  "Đăng nhập hai bước bằng ứng dụng xác thực đã bị tắt.",
  "Mã đăng nhập qua email đã bị tắt.",
  "Một khóa truy cập mới đã được thêm vào tài khoản của bạn.",
  "Việc này xảy ra lúc {when} (UTC).",
  "Không phải bạn? Hãy đặt lại mật khẩu ngay, rồi liên hệ với chúng tôi.",
  "Đặt lại mật khẩu"
 ],
 "zh": [
  "你的 VolunTrack 账号有安全变更",
  "你的密码已更改。",
  "使用验证器应用的两步登录已关闭。",
  "通过邮件发送的登录验证码已关闭。",
  "你的账号添加了一个新的通行密钥。",
  "发生时间：{when}（UTC）。",
  "不是你？请立即重置密码，然后联系我们。",
  "重置我的密码"
 ],
 "hi": [
  "आपके VolunTrack खाते में सुरक्षा बदलाव",
  "आपका पासवर्ड बदला गया।",
  "ऑथेंटिकेटर ऐप से दो-चरणीय साइन-इन बंद किया गया।",
  "ईमेल से साइन-इन कोड बंद किए गए।",
  "आपके खाते में एक नई पासकी जोड़ी गई।",
  "यह {when} (UTC) को हुआ।",
  "आप नहीं थे? तुरंत अपना पासवर्ड रीसेट करें, फिर हमसे संपर्क करें।",
  "मेरा पासवर्ड रीसेट करें"
 ],
 "ar": [
  "تغيير أمني في حسابك على VolunTrack",
  "تم تغيير كلمة المرور.",
  "تم إيقاف تسجيل الدخول بخطوتين عبر تطبيق المصادقة.",
  "تم إيقاف رموز تسجيل الدخول عبر البريد الإلكتروني.",
  "تمت إضافة مفتاح مرور جديد إلى حسابك.",
  "حدث هذا في {when} (UTC).",
  "لست أنت؟ أعد تعيين كلمة المرور فورًا، ثم تواصل معنا.",
  "إعادة تعيين كلمة المرور"
 ],
 "pt": [
  "Alteração de segurança na sua conta do VolunTrack",
  "Sua senha foi alterada.",
  "O login em duas etapas com app autenticador foi desativado.",
  "Os códigos de login por e-mail foram desativados.",
  "Uma nova chave de acesso foi adicionada à sua conta.",
  "Isso aconteceu em {when} (UTC).",
  "Não foi você? Redefina sua senha agora mesmo e depois fale com a gente.",
  "Redefinir minha senha"
 ],
 "fr": [
  "Modification de sécurité sur votre compte VolunTrack",
  "Votre mot de passe a été modifié.",
  "La connexion en deux étapes avec une application d’authentification a été désactivée.",
  "Les codes de connexion par e-mail ont été désactivés.",
  "Une nouvelle clé d’accès a été ajoutée à votre compte.",
  "C’est arrivé le {when} (UTC).",
  "Ce n’était pas vous ? Réinitialisez votre mot de passe tout de suite, puis contactez-nous.",
  "Réinitialiser mon mot de passe"
 ],
 "bn": [
  "আপনার VolunTrack অ্যাকাউন্টে নিরাপত্তা পরিবর্তন",
  "আপনার পাসওয়ার্ড বদলানো হয়েছে।",
  "অথেনটিকেটর অ্যাপ দিয়ে দুই-ধাপের সাইন-ইন বন্ধ করা হয়েছে।",
  "ইমেইলে সাইন-ইন কোড বন্ধ করা হয়েছে।",
  "আপনার অ্যাকাউন্টে একটি নতুন পাসকি যোগ করা হয়েছে।",
  "এটি {when} (UTC)-এ ঘটেছে।",
  "আপনি নন? এখনই পাসওয়ার্ড রিসেট করুন, তারপর আমাদের সাথে যোগাযোগ করুন।",
  "আমার পাসওয়ার্ড রিসেট করুন"
 ],
 "ru": [
  "Изменение безопасности в вашем аккаунте VolunTrack",
  "Ваш пароль изменён.",
  "Двухэтапный вход через приложение-аутентификатор отключён.",
  "Коды для входа по почте отключены.",
  "В ваш аккаунт добавлен новый ключ доступа.",
  "Это произошло {when} (UTC).",
  "Это были не вы? Сразу сбросьте пароль, а затем напишите нам.",
  "Сбросить пароль"
 ],
 "ja": [
  "VolunTrackアカウントのセキュリティ変更",
  "パスワードが変更されました。",
  "認証アプリによる2段階サインインがオフになりました。",
  "メールによるサインインコードがオフになりました。",
  "アカウントに新しいパスキーが追加されました。",
  "日時：{when}（UTC）",
  "心当たりがない場合は、すぐにパスワードをリセットしてから、お問い合わせください。",
  "パスワードをリセット"
 ]
}

// Lifecycle emails (#1404).
const K12 = ["Finish creating your VolunTrack account", "You started setting up a free VolunTrack club but didn’t finish.", "You started signing up for VolunTrack but didn’t finish.", "It takes about a minute: open the link, fill in the form again, and enter the new code we email you.", "Finish signing up", "If you didn’t start this, ignore this email. We won’t email you about it again.", "Get your first students on VolunTrack", "Your free club is ready, but no students have joined yet.", "Your school account is ready, but no students have joined yet.", "Here are three quick ways to get them started:", "Share your join link: {link}", "Or tell students to type your school code when they sign up: {code}", "Print the flyer with a QR code from your starter kit and put it up in class.", "Questions? Just reply to this email."]
const T12 = {
 "es": [
  "Termina de crear tu cuenta de VolunTrack",
  "Empezaste a crear un club gratis de VolunTrack, pero no terminaste.",
  "Empezaste a registrarte en VolunTrack, pero no terminaste.",
  "Toma como un minuto: abre el enlace, llena el formulario otra vez e ingresa el nuevo código que te enviaremos por correo.",
  "Terminar el registro",
  "Si no fuiste tú, ignora este correo. No te volveremos a escribir sobre esto.",
  "Consigue tus primeros estudiantes en VolunTrack",
  "Tu club gratis está listo, pero todavía no se ha unido ningún estudiante.",
  "Tu cuenta escolar está lista, pero todavía no se ha unido ningún estudiante.",
  "Tres formas rápidas de empezar:",
  "Comparte tu enlace para unirse: {link}",
  "O pide a los estudiantes que escriban el código de tu escuela al registrarse: {code}",
  "Imprime el volante con código QR de tu kit de inicio y ponlo en el salón.",
  "¿Preguntas? Solo responde a este correo."
 ],
 "vi": [
  "Hoàn tất tạo tài khoản VolunTrack của bạn",
  "Bạn đã bắt đầu tạo một câu lạc bộ VolunTrack miễn phí nhưng chưa hoàn tất.",
  "Bạn đã bắt đầu đăng ký VolunTrack nhưng chưa hoàn tất.",
  "Chỉ mất khoảng một phút: mở liên kết, điền lại biểu mẫu và nhập mã mới chúng tôi gửi qua email.",
  "Hoàn tất đăng ký",
  "Nếu không phải bạn, hãy bỏ qua email này. Chúng tôi sẽ không gửi email về việc này nữa.",
  "Đưa những học sinh đầu tiên lên VolunTrack",
  "Câu lạc bộ miễn phí của bạn đã sẵn sàng, nhưng chưa có học sinh nào tham gia.",
  "Tài khoản trường của bạn đã sẵn sàng, nhưng chưa có học sinh nào tham gia.",
  "Ba cách nhanh để bắt đầu:",
  "Chia sẻ liên kết tham gia: {link}",
  "Hoặc bảo học sinh nhập mã trường khi đăng ký: {code}",
  "In tờ rơi có mã QR trong bộ khởi đầu và dán trong lớp.",
  "Có câu hỏi? Chỉ cần trả lời email này."
 ],
 "zh": [
  "完成创建你的 VolunTrack 账号",
  "你开始创建免费的 VolunTrack 社团，但还没有完成。",
  "你开始注册 VolunTrack，但还没有完成。",
  "只需大约一分钟：打开链接，重新填写表单，然后输入我们通过邮件发送的新验证码。",
  "完成注册",
  "如果不是你本人操作，请忽略这封邮件。我们不会再就此事给你发邮件。",
  "让第一批学生加入 VolunTrack",
  "你的免费社团已准备好，但还没有学生加入。",
  "你的学校账号已准备好，但还没有学生加入。",
  "三种快速开始的方法：",
  "分享你的加入链接：{link}",
  "或者让学生在注册时输入你的学校代码：{code}",
  "打印入门工具包中带二维码的传单，贴在教室里。",
  "有问题？直接回复这封邮件即可。"
 ],
 "hi": [
  "अपना VolunTrack खाता बनाना पूरा करें",
  "आपने मुफ़्त VolunTrack क्लब बनाना शुरू किया था, लेकिन पूरा नहीं किया।",
  "आपने VolunTrack पर साइन अप करना शुरू किया था, लेकिन पूरा नहीं किया।",
  "इसमें लगभग एक मिनट लगता है: लिंक खोलें, फ़ॉर्म फिर से भरें, और हमारे ईमेल किए गए नए कोड को डालें।",
  "साइन अप पूरा करें",
  "अगर यह आपने शुरू नहीं किया, तो इस ईमेल को अनदेखा करें। हम इसके बारे में आपको फिर ईमेल नहीं करेंगे।",
  "VolunTrack पर अपने पहले छात्र जोड़ें",
  "आपका मुफ़्त क्लब तैयार है, लेकिन अभी तक कोई छात्र नहीं जुड़ा है।",
  "आपका स्कूल खाता तैयार है, लेकिन अभी तक कोई छात्र नहीं जुड़ा है।",
  "शुरू करने के तीन आसान तरीके:",
  "अपना जुड़ने का लिंक साझा करें: {link}",
  "या छात्रों से साइन अप करते समय अपना स्कूल कोड डालने को कहें: {code}",
  "अपनी स्टार्टर किट से QR कोड वाला फ़्लायर प्रिंट करें और कक्षा में लगाएँ।",
  "कोई सवाल? बस इस ईमेल का जवाब दें।"
 ],
 "ar": [
  "أكمل إنشاء حسابك في VolunTrack",
  "بدأت إنشاء نادٍ مجاني في VolunTrack لكنك لم تكمل.",
  "بدأت التسجيل في VolunTrack لكنك لم تكمل.",
  "يستغرق الأمر دقيقة تقريبًا: افتح الرابط، واملأ النموذج مرة أخرى، وأدخل الرمز الجديد الذي نرسله إلى بريدك.",
  "إكمال التسجيل",
  "إن لم تكن أنت من بدأ هذا، فتجاهل هذه الرسالة. لن نراسلك بشأنه مرة أخرى.",
  "أضف أول طلابك إلى VolunTrack",
  "ناديك المجاني جاهز، لكن لم ينضم أي طالب بعد.",
  "حساب مدرستك جاهز، لكن لم ينضم أي طالب بعد.",
  "ثلاث طرق سريعة للبدء:",
  "شارك رابط الانضمام: {link}",
  "أو اطلب من الطلاب كتابة رمز مدرستك عند التسجيل: {code}",
  "اطبع النشرة التي تحمل رمز QR من مجموعة البدء وعلّقها في الفصل.",
  "لديك أسئلة؟ فقط رد على هذه الرسالة."
 ],
 "pt": [
  "Termine de criar sua conta do VolunTrack",
  "Você começou a criar um clube grátis no VolunTrack, mas não terminou.",
  "Você começou a se cadastrar no VolunTrack, mas não terminou.",
  "Leva cerca de um minuto: abra o link, preencha o formulário de novo e digite o novo código que enviaremos por e-mail.",
  "Terminar o cadastro",
  "Se não foi você, ignore este e-mail. Não vamos escrever sobre isso de novo.",
  "Traga seus primeiros alunos para o VolunTrack",
  "Seu clube grátis está pronto, mas nenhum aluno entrou ainda.",
  "A conta da sua escola está pronta, mas nenhum aluno entrou ainda.",
  "Três jeitos rápidos de começar:",
  "Compartilhe seu link de entrada: {link}",
  "Ou peça aos alunos que digitem o código da sua escola ao se cadastrar: {code}",
  "Imprima o folheto com QR code do seu kit inicial e coloque na sala.",
  "Dúvidas? É só responder a este e-mail."
 ],
 "fr": [
  "Terminez la création de votre compte VolunTrack",
  "Vous avez commencé à créer un club VolunTrack gratuit sans terminer.",
  "Vous avez commencé à vous inscrire sur VolunTrack sans terminer.",
  "Cela prend environ une minute : ouvrez le lien, remplissez à nouveau le formulaire et saisissez le nouveau code que nous vous enverrons par e-mail.",
  "Terminer l’inscription",
  "Si ce n’était pas vous, ignorez cet e-mail. Nous ne vous écrirons plus à ce sujet.",
  "Faites venir vos premiers élèves sur VolunTrack",
  "Votre club gratuit est prêt, mais aucun élève ne l’a encore rejoint.",
  "Le compte de votre établissement est prêt, mais aucun élève ne l’a encore rejoint.",
  "Trois façons rapides de commencer :",
  "Partagez votre lien d’inscription : {link}",
  "Ou demandez aux élèves de saisir le code de votre établissement à l’inscription : {code}",
  "Imprimez l’affiche avec un QR code de votre kit de démarrage et affichez-la en classe.",
  "Des questions ? Répondez simplement à cet e-mail."
 ],
 "bn": [
  "আপনার VolunTrack অ্যাকাউন্ট তৈরি শেষ করুন",
  "আপনি একটি বিনামূল্যের VolunTrack ক্লাব তৈরি শুরু করেছিলেন, কিন্তু শেষ করেননি।",
  "আপনি VolunTrack-এ সাইন আপ শুরু করেছিলেন, কিন্তু শেষ করেননি।",
  "প্রায় এক মিনিট লাগে: লিংকটি খুলুন, ফর্মটি আবার পূরণ করুন, আর আমাদের ইমেইল করা নতুন কোডটি দিন।",
  "সাইন আপ শেষ করুন",
  "আপনি এটি শুরু না করলে এই ইমেইলটি উপেক্ষা করুন। আমরা এ বিষয়ে আর ইমেইল করব না।",
  "VolunTrack-এ আপনার প্রথম শিক্ষার্থীদের যুক্ত করুন",
  "আপনার বিনামূল্যের ক্লাব প্রস্তুত, কিন্তু এখনো কোনো শিক্ষার্থী যোগ দেয়নি।",
  "আপনার স্কুল অ্যাকাউন্ট প্রস্তুত, কিন্তু এখনো কোনো শিক্ষার্থী যোগ দেয়নি।",
  "শুরু করার তিনটি সহজ উপায়:",
  "আপনার যোগদানের লিংক শেয়ার করুন: {link}",
  "অথবা শিক্ষার্থীদের সাইন আপের সময় আপনার স্কুল কোড লিখতে বলুন: {code}",
  "আপনার স্টার্টার কিট থেকে QR কোডসহ ফ্লায়ার প্রিন্ট করে ক্লাসে লাগান।",
  "প্রশ্ন আছে? শুধু এই ইমেইলের উত্তর দিন।"
 ],
 "ru": [
  "Завершите создание аккаунта VolunTrack",
  "Вы начали создавать бесплатный клуб в VolunTrack, но не закончили.",
  "Вы начали регистрироваться в VolunTrack, но не закончили.",
  "Это займёт около минуты: откройте ссылку, заполните форму ещё раз и введите новый код, который мы пришлём на почту.",
  "Завершить регистрацию",
  "Если это были не вы, просто проигнорируйте письмо. Больше мы об этом не напишем.",
  "Пригласите первых учеников в VolunTrack",
  "Ваш бесплатный клуб готов, но пока никто из учеников не присоединился.",
  "Аккаунт вашей школы готов, но пока никто из учеников не присоединился.",
  "Три быстрых способа начать:",
  "Поделитесь ссылкой для вступления: {link}",
  "Или попросите учеников ввести код школы при регистрации: {code}",
  "Распечатайте листовку с QR-кодом из стартового набора и повесьте в классе.",
  "Есть вопросы? Просто ответьте на это письмо."
 ],
 "ja": [
  "VolunTrackアカウントの作成を完了してください",
  "無料のVolunTrackクラブの作成を始めましたが、まだ完了していません。",
  "VolunTrackへの登録を始めましたが、まだ完了していません。",
  "1分ほどで終わります。リンクを開いてフォームにもう一度入力し、メールでお送りする新しいコードを入力してください。",
  "登録を完了する",
  "心当たりがない場合は、このメールを無視してください。この件で再度ご連絡することはありません。",
  "最初の生徒をVolunTrackに招待しましょう",
  "無料クラブの準備はできていますが、まだ生徒が参加していません。",
  "学校アカウントの準備はできていますが、まだ生徒が参加していません。",
  "すぐに始められる3つの方法：",
  "参加リンクを共有する：{link}",
  "または、登録時に学校コードを入力するよう生徒に伝える：{code}",
  "スターターキットのQRコード付きチラシを印刷して教室に貼る。",
  "ご質問はこのメールに返信してください。"
 ]
}

// Account ID email (#1502).
const K13 = ["Your VolunTrack account ID: {code}", "Your account ID is:", "What it’s for: when you contact us (the Contact page or live help), give us this ID and we can find your account straight away, without asking for personal details.", "You can always find it in Settings → Your account ID.", "It isn’t a password and can’t be used to sign in, so it’s safe to share with our team. We will never ask for your password.", "Your school’s customer ID is:", "Your organization’s customer ID is:", "Put the customer ID on bank transfers and other payments, so we can match each payment to your account."]
const T13 = {
 "es": [
  "Tu ID de cuenta de VolunTrack: {code}",
  "Tu ID de cuenta es:",
  "Para qué sirve: cuando nos contactes (la página de Contacto o la ayuda en vivo), danos este ID y podremos encontrar tu cuenta enseguida, sin pedirte datos personales.",
  "Siempre lo encontrarás en Configuración → Tu ID de cuenta.",
  "No es una contraseña y no sirve para iniciar sesión, así que puedes compartirlo con nuestro equipo sin riesgo. Nunca te pediremos tu contraseña.",
  "El ID de cliente de tu escuela es:",
  "El ID de cliente de tu organización es:",
  "Pon el ID de cliente en las transferencias bancarias y otros pagos, para que podamos asociar cada pago a tu cuenta."
 ],
 "vi": [
  "Mã tài khoản VolunTrack của bạn: {code}",
  "Mã tài khoản của bạn là:",
  "Dùng để làm gì: khi bạn liên hệ với chúng tôi (trang Liên hệ hoặc hỗ trợ trực tiếp), hãy cho chúng tôi mã này để chúng tôi tìm thấy tài khoản của bạn ngay, không cần hỏi thông tin cá nhân.",
  "Bạn luôn có thể tìm thấy nó trong Cài đặt → Mã tài khoản của bạn.",
  "Đây không phải mật khẩu và không thể dùng để đăng nhập, nên bạn có thể chia sẻ an toàn với đội ngũ của chúng tôi. Chúng tôi sẽ không bao giờ hỏi mật khẩu của bạn.",
  "Mã khách hàng của trường bạn là:",
  "Mã khách hàng của tổ chức bạn là:",
  "Hãy ghi mã khách hàng trên chuyển khoản ngân hàng và các khoản thanh toán khác, để chúng tôi đối chiếu từng khoản với tài khoản của bạn."
 ],
 "zh": [
  "你的 VolunTrack 账号 ID：{code}",
  "你的账号 ID 是：",
  "用途：当你联系我们（联系页面或在线帮助）时，提供这个 ID，我们就能立即找到你的账号，无需询问个人信息。",
  "你随时可以在 设置 → 你的账号 ID 中找到它。",
  "它不是密码，也不能用来登录，所以可以放心地告诉我们的团队。我们绝不会向你索要密码。",
  "你学校的客户 ID 是：",
  "你组织的客户 ID 是：",
  "请在银行转账和其他付款中填写客户 ID，方便我们把每笔付款对应到你的账号。"
 ],
 "hi": [
  "आपकी VolunTrack खाता ID: {code}",
  "आपकी खाता ID है:",
  "यह किस लिए है: जब आप हमसे संपर्क करें (संपर्क पेज या लाइव मदद), तो हमें यह ID दें और हम बिना कोई निजी जानकारी पूछे तुरंत आपका खाता ढूँढ लेंगे।",
  "यह आपको हमेशा सेटिंग्स → आपकी खाता ID में मिल जाएगी।",
  "यह पासवर्ड नहीं है और इससे साइन इन नहीं किया जा सकता, इसलिए इसे हमारी टीम के साथ शेयर करना सुरक्षित है। हम कभी आपका पासवर्ड नहीं माँगेंगे।",
  "आपके स्कूल की ग्राहक ID है:",
  "आपके संगठन की ग्राहक ID है:",
  "बैंक ट्रांसफ़र और दूसरे भुगतानों पर ग्राहक ID लिखें, ताकि हम हर भुगतान को आपके खाते से मिला सकें।"
 ],
 "ar": [
  "معرّف حسابك في VolunTrack: {code}",
  "معرّف حسابك هو:",
  "فيمَ يُستخدم: عندما تتواصل معنا (صفحة الاتصال أو المساعدة المباشرة)، أعطنا هذا المعرّف لنجد حسابك فورًا دون أن نسألك عن بيانات شخصية.",
  "تجده دائمًا في الإعدادات ← معرّف حسابك.",
  "ليس كلمة مرور ولا يمكن استخدامه لتسجيل الدخول، لذا يمكنك مشاركته مع فريقنا بأمان. لن نطلب منك كلمة المرور أبدًا.",
  "معرّف العميل لمدرستك هو:",
  "معرّف العميل لمؤسستك هو:",
  "اكتب معرّف العميل في التحويلات البنكية والمدفوعات الأخرى، لنتمكن من ربط كل دفعة بحسابك."
 ],
 "pt": [
  "Seu ID de conta do VolunTrack: {code}",
  "Seu ID de conta é:",
  "Para que serve: quando falar com a gente (página de Contato ou ajuda ao vivo), informe este ID e encontramos sua conta na hora, sem pedir dados pessoais.",
  "Você sempre encontra ele em Configurações → Seu ID de conta.",
  "Não é uma senha e não serve para entrar, então é seguro compartilhar com nossa equipe. Nunca vamos pedir sua senha.",
  "O ID de cliente da sua escola é:",
  "O ID de cliente da sua organização é:",
  "Coloque o ID de cliente nas transferências bancárias e outros pagamentos, para podermos ligar cada pagamento à sua conta."
 ],
 "fr": [
  "Votre identifiant de compte VolunTrack : {code}",
  "Votre identifiant de compte est :",
  "À quoi il sert : quand vous nous contactez (page Contact ou aide en direct), donnez-nous cet identifiant et nous trouverons votre compte tout de suite, sans vous demander d’informations personnelles.",
  "Vous le retrouverez toujours dans Paramètres → Votre identifiant de compte.",
  "Ce n’est pas un mot de passe et il ne permet pas de se connecter : vous pouvez le donner à notre équipe sans risque. Nous ne vous demanderons jamais votre mot de passe.",
  "L’identifiant client de votre école est :",
  "L’identifiant client de votre organisation est :",
  "Indiquez l’identifiant client sur les virements et autres paiements, pour que nous puissions rattacher chaque paiement à votre compte."
 ],
 "bn": [
  "আপনার VolunTrack অ্যাকাউন্ট আইডি: {code}",
  "আপনার অ্যাকাউন্ট আইডি:",
  "এটি কীসের জন্য: আমাদের সঙ্গে যোগাযোগ করলে (যোগাযোগ পেজ বা লাইভ সাহায্য), এই আইডিটি দিন, আমরা কোনো ব্যক্তিগত তথ্য না চেয়েই সঙ্গে সঙ্গে আপনার অ্যাকাউন্ট খুঁজে পাব।",
  "এটি সবসময় সেটিংস → আপনার অ্যাকাউন্ট আইডি-তে পাবেন।",
  "এটি পাসওয়ার্ড নয় এবং এ দিয়ে সাইন ইন করা যায় না, তাই আমাদের দলকে দেওয়া নিরাপদ। আমরা কখনো আপনার পাসওয়ার্ড চাইব না।",
  "আপনার স্কুলের গ্রাহক আইডি:",
  "আপনার প্রতিষ্ঠানের গ্রাহক আইডি:",
  "ব্যাংক ট্রান্সফার ও অন্যান্য পেমেন্টে গ্রাহক আইডি লিখুন, যাতে আমরা প্রতিটি পেমেন্ট আপনার অ্যাকাউন্টের সঙ্গে মেলাতে পারি।"
 ],
 "ru": [
  "Ваш ID аккаунта VolunTrack: {code}",
  "Ваш ID аккаунта:",
  "Зачем он нужен: когда вы пишете нам (страница «Связаться» или живая помощь), назовите этот ID, и мы сразу найдём ваш аккаунт, не спрашивая личных данных.",
  "Его всегда можно найти в разделе Настройки → Ваш ID аккаунта.",
  "Это не пароль, и войти с ним нельзя, поэтому его безопасно сообщать нашей команде. Мы никогда не попросим ваш пароль.",
  "ID клиента вашей школы:",
  "ID клиента вашей организации:",
  "Указывайте ID клиента в банковских переводах и других платежах, чтобы мы могли сопоставить каждый платёж с вашим аккаунтом."
 ],
 "ja": [
  "あなたのVolunTrackアカウントID：{code}",
  "あなたのアカウントIDは：",
  "用途：お問い合わせ（お問い合わせページやライブヘルプ）の際にこのIDを伝えていただければ、個人情報をうかがわずにすぐアカウントを見つけられます。",
  "いつでも 設定 → あなたのアカウントID で確認できます。",
  "パスワードではなく、サインインにも使えないので、私たちのチームに伝えても安全です。パスワードをおうかがいすることは決してありません。",
  "学校のお客様IDは：",
  "組織のお客様IDは：",
  "銀行振込やその他のお支払いにはお客様IDを記載してください。各お支払いをアカウントと照合できます。"
 ]
}
// Expired supervisor link (#1512).
const K14 = ["Your supervisor didn’t confirm your hours yet", "Your supervisor", "{who} didn’t confirm the {hours} hour(s) you logged for “{activity}” within 60 days, so that link has expired.", "If they still need to confirm them, send a new link. They’ll get it by email, with a reminder every week.", "Send a new link"]
const T14 = {
 "es": [
  "Tu supervisor todavía no confirmó tus horas",
  "Tu supervisor",
  "{who} no confirmó las {hours} hora(s) que registraste en “{activity}” en 60 días, así que ese enlace venció.",
  "Si todavía tiene que confirmarlas, envíale un enlace nuevo. Lo recibirá por correo, con un recordatorio cada semana.",
  "Enviar un enlace nuevo"
 ],
 "vi": [
  "Người giám sát của bạn vẫn chưa xác nhận giờ của bạn",
  "Người giám sát của bạn",
  "{who} chưa xác nhận {hours} giờ bạn ghi cho “{activity}” trong vòng 60 ngày, nên liên kết đó đã hết hạn.",
  "Nếu họ vẫn cần xác nhận, hãy gửi một liên kết mới. Họ sẽ nhận qua email, kèm lời nhắc mỗi tuần.",
  "Gửi liên kết mới"
 ],
 "zh": [
  "你的主管还没有确认你的时数",
  "你的主管",
  "{who} 在 60 天内没有确认你为“{activity}”记录的 {hours} 小时，因此该链接已过期。",
  "如果他们仍需确认，请发送新链接。他们会通过电子邮件收到，并且每周收到一次提醒。",
  "发送新链接"
 ],
 "hi": [
  "आपके सुपरवाइज़र ने अभी तक आपके घंटे पुष्टि नहीं किए",
  "आपके सुपरवाइज़र",
  "{who} ने “{activity}” के लिए दर्ज आपके {hours} घंटे 60 दिनों में पुष्टि नहीं किए, इसलिए वह लिंक खत्म हो गया है।",
  "अगर उन्हें अभी भी पुष्टि करनी है, तो एक नया लिंक भेजें। उन्हें यह ईमेल से मिलेगा, हर हफ़्ते एक रिमाइंडर के साथ।",
  "नया लिंक भेजें"
 ],
 "ar": [
  "لم يؤكد مشرفك ساعاتك بعد",
  "مشرفك",
  "لم يؤكد {who} الساعات ({hours}) التي سجلتها لـ “{activity}” خلال 60 يومًا، لذا انتهت صلاحية ذلك الرابط.",
  "إن كان لا يزال بحاجة إلى تأكيدها، أرسل رابطًا جديدًا. سيصله بالبريد الإلكتروني مع تذكير كل أسبوع.",
  "إرسال رابط جديد"
 ],
 "pt": [
  "Seu supervisor ainda não confirmou suas horas",
  "Seu supervisor",
  "{who} não confirmou as {hours} hora(s) que você registrou em “{activity}” em 60 dias, então esse link expirou.",
  "Se ainda precisar confirmar, envie um link novo. Ele recebe por e-mail, com um lembrete toda semana.",
  "Enviar um link novo"
 ],
 "fr": [
  "Ton responsable n’a pas encore confirmé tes heures",
  "Ton responsable",
  "{who} n’a pas confirmé les {hours} heure(s) que tu as enregistrées pour « {activity} » en 60 jours, ce lien a donc expiré.",
  "S’il doit encore les confirmer, envoie-lui un nouveau lien. Il le recevra par e-mail, avec un rappel chaque semaine.",
  "Envoyer un nouveau lien"
 ],
 "bn": [
  "তোমার সুপারভাইজার এখনো তোমার ঘণ্টা নিশ্চিত করেননি",
  "তোমার সুপারভাইজার",
  "{who} “{activity}”-এর জন্য তোমার লেখা {hours} ঘণ্টা ৬০ দিনের মধ্যে নিশ্চিত করেননি, তাই সেই লিংকের মেয়াদ শেষ।",
  "এখনো নিশ্চিত করার দরকার হলে একটি নতুন লিংক পাঠাও। তিনি ইমেলে পাবেন, প্রতি সপ্তাহে একটি রিমাইন্ডারসহ।",
  "নতুন লিংক পাঠাও"
 ],
 "ru": [
  "Твой руководитель ещё не подтвердил твои часы",
  "Твой руководитель",
  "{who} не подтвердил(а) {hours} ч. за «{activity}» в течение 60 дней, поэтому ссылка больше не действует.",
  "Если подтверждение ещё нужно, отправь новую ссылку. Она придёт по почте, с напоминанием каждую неделю.",
  "Отправить новую ссылку"
 ],
 "ja": [
  "監督者がまだ時間を確認していません",
  "監督者",
  "{who} が「{activity}」で記録した {hours} 時間を60日以内に確認しなかったため、そのリンクは期限切れになりました。",
  "まだ確認が必要なら、新しいリンクを送ってください。メールで届き、毎週リマインダーも送られます。",
  "新しいリンクを送る"
 ]
}

// Wrong supervisor (#1514).
const K15 = ["Check your supervisor’s email", "{email} says they aren’t the right person to confirm the {hours} hour(s) you logged for “{activity}”, so we won’t email them about it again.", "Check the email address, fix it, and send a new link."]
const T15 = {
 "es": [
  "Revisa el correo de tu supervisor",
  "{email} dice que no es la persona indicada para confirmar las {hours} hora(s) que registraste en “{activity}”, así que no le volveremos a escribir sobre esto.",
  "Revisa la dirección de correo, corrígela y envía un enlace nuevo."
 ],
 "vi": [
  "Kiểm tra email người giám sát của bạn",
  "{email} cho biết họ không phải người phù hợp để xác nhận {hours} giờ bạn ghi cho “{activity}”, nên chúng tôi sẽ không email họ về việc này nữa.",
  "Hãy kiểm tra địa chỉ email, sửa lại và gửi một liên kết mới."
 ],
 "zh": [
  "请检查你主管的邮箱",
  "{email} 表示自己不是确认你为“{activity}”记录的 {hours} 小时的合适人选，所以我们不会再就此给对方发邮件。",
  "请检查邮箱地址，改正后发送新链接。"
 ],
 "hi": [
  "अपने सुपरवाइज़र का ईमेल जाँचें",
  "{email} का कहना है कि वे “{activity}” के लिए दर्ज आपके {hours} घंटे पुष्टि करने के लिए सही व्यक्ति नहीं हैं, इसलिए हम उन्हें इस बारे में फिर ईमेल नहीं करेंगे।",
  "ईमेल पता जाँचें, ठीक करें और नया लिंक भेजें।"
 ],
 "ar": [
  "تحقق من بريد مشرفك",
  "يقول {email} إنه ليس الشخص المناسب لتأكيد الساعات ({hours}) التي سجلتها لـ “{activity}”، لذا لن نراسله بشأنها مرة أخرى.",
  "تحقق من عنوان البريد، وصحّحه، ثم أرسل رابطًا جديدًا."
 ],
 "pt": [
  "Confira o e-mail do seu supervisor",
  "{email} diz que não é a pessoa certa para confirmar as {hours} hora(s) que você registrou em “{activity}”, então não vamos mais escrever para essa pessoa sobre isso.",
  "Confira o endereço de e-mail, corrija e envie um link novo."
 ],
 "fr": [
  "Vérifie l’e-mail de ton responsable",
  "{email} indique ne pas être la bonne personne pour confirmer les {hours} heure(s) que tu as enregistrées pour « {activity} », nous ne lui écrirons donc plus à ce sujet.",
  "Vérifie l’adresse e-mail, corrige-la et envoie un nouveau lien."
 ],
 "bn": [
  "তোমার সুপারভাইজারের ইমেল দেখে নাও",
  "{email} বলছেন তিনি “{activity}”-এর জন্য তোমার লেখা {hours} ঘণ্টা নিশ্চিত করার সঠিক ব্যক্তি নন, তাই এ বিষয়ে তাঁকে আর ইমেল করা হবে না।",
  "ইমেল ঠিকানাটি দেখো, ঠিক করো, আর একটি নতুন লিংক পাঠাও।"
 ],
 "ru": [
  "Проверь почту руководителя",
  "{email} сообщает, что не может подтвердить {hours} ч. за «{activity}», поэтому мы больше не будем писать по этому поводу.",
  "Проверь адрес почты, исправь его и отправь новую ссылку."
 ],
 "ja": [
  "監督者のメールアドレスを確認してください",
  "{email} から、「{activity}」で記録した {hours} 時間を確認する立場ではないと連絡がありました。この件で今後メールは送りません。",
  "メールアドレスを確認して直し、新しいリンクを送ってください。"
 ]
}

// "Your week" Monday note (#1561, server/yourWeek.js).
const K16 = ["You logged {h} hours last week.", "No hours logged last week.", "🔥 {n}-week streak.", "🧊 A streak freeze covered last week.", "🧊 Streak freezes saved: {n}.", "🎉 You reached your {g}-hour goal.", "{left} hours to go for your {g}-hour goal.", "Your week: {h} hours", "Your week: keep your streak going", "Your week on VolunTrack", "1 event in the next 7 days:", "{n} events in the next 7 days:", "{title} ({taken} of {spots} spots)", "1 sign-up is waiting for you.", "{n} sign-ups are waiting for you.", "Your week: sign-ups to review", "Your week: {n} upcoming events", "Your week: 1 upcoming event"]
const T16 = {
 "es": [
  "Registraste {h} horas la semana pasada.",
  "No registraste horas la semana pasada.",
  "🔥 Racha de {n} semanas.",
  "🧊 Una protección de racha cubrió la semana pasada.",
  "🧊 Protecciones de racha guardadas: {n}.",
  "🎉 Alcanzaste tu meta de {g} horas.",
  "Te faltan {left} horas para tu meta de {g} horas.",
  "Tu semana: {h} horas",
  "Tu semana: mantén tu racha",
  "Tu semana en VolunTrack",
  "1 evento en los próximos 7 días:",
  "{n} eventos en los próximos 7 días:",
  "{title} ({taken} de {spots} lugares)",
  "1 inscripción te está esperando.",
  "{n} inscripciones te están esperando.",
  "Tu semana: inscripciones por revisar",
  "Tu semana: {n} eventos próximos",
  "Tu semana: 1 evento próximo"
 ],
 "vi": [
  "Tuần trước bạn đã ghi {h} giờ.",
  "Tuần trước bạn chưa ghi giờ nào.",
  "🔥 Chuỗi {n} tuần.",
  "🧊 Một lượt giữ chuỗi đã bù cho tuần trước.",
  "🧊 Lượt giữ chuỗi đã lưu: {n}.",
  "🎉 Bạn đã đạt mục tiêu {g} giờ.",
  "Còn {left} giờ nữa để đạt mục tiêu {g} giờ.",
  "Tuần của bạn: {h} giờ",
  "Tuần của bạn: hãy giữ chuỗi",
  "Tuần của bạn trên VolunTrack",
  "1 sự kiện trong 7 ngày tới:",
  "{n} sự kiện trong 7 ngày tới:",
  "{title} ({taken}/{spots} chỗ)",
  "1 lượt đăng ký đang chờ bạn.",
  "{n} lượt đăng ký đang chờ bạn.",
  "Tuần của bạn: lượt đăng ký cần xem",
  "Tuần của bạn: {n} sự kiện sắp tới",
  "Tuần của bạn: 1 sự kiện sắp tới"
 ],
 "zh": [
  "你上周记录了 {h} 小时。",
  "你上周没有记录时长。",
  "🔥 已连续 {n} 周。",
  "🧊 上周由一次连续记录保护补上了。",
  "🧊 已存的连续记录保护：{n} 次。",
  "🎉 你已达成 {g} 小时的目标。",
  "距离 {g} 小时的目标还差 {left} 小时。",
  "你的一周：{h} 小时",
  "你的一周：保持连续记录",
  "你在 VolunTrack 的一周",
  "未来 7 天有 1 个活动：",
  "未来 7 天有 {n} 个活动：",
  "{title}（{taken}/{spots} 个名额）",
  "有 1 个报名等你处理。",
  "有 {n} 个报名等你处理。",
  "你的一周：有报名待审核",
  "你的一周：{n} 个即将到来的活动",
  "你的一周：1 个即将到来的活动"
 ],
 "hi": [
  "आपने पिछले हफ़्ते {h} घंटे दर्ज किए।",
  "पिछले हफ़्ते कोई घंटे दर्ज नहीं हुए।",
  "🔥 {n} हफ़्ते की स्ट्रीक।",
  "🧊 पिछले हफ़्ते को एक स्ट्रीक फ़्रीज़ ने बचा लिया।",
  "🧊 बचे स्ट्रीक फ़्रीज़: {n}।",
  "🎉 आपने अपना {g} घंटे का लक्ष्य पूरा कर लिया।",
  "आपके {g} घंटे के लक्ष्य में {left} घंटे बाकी हैं।",
  "आपका हफ़्ता: {h} घंटे",
  "आपका हफ़्ता: अपनी स्ट्रीक जारी रखें",
  "VolunTrack पर आपका हफ़्ता",
  "अगले 7 दिनों में 1 इवेंट:",
  "अगले 7 दिनों में {n} इवेंट:",
  "{title} ({spots} में से {taken} जगहें)",
  "1 साइन-अप आपका इंतज़ार कर रहा है।",
  "{n} साइन-अप आपका इंतज़ार कर रहे हैं।",
  "आपका हफ़्ता: देखने के लिए साइन-अप",
  "आपका हफ़्ता: {n} आने वाले इवेंट",
  "आपका हफ़्ता: 1 आने वाला इवेंट"
 ],
 "ar": [
  "سجّلت {h} ساعات الأسبوع الماضي.",
  "لم تسجّل أي ساعات الأسبوع الماضي.",
  "🔥 سلسلة من {n} أسابيع.",
  "🧊 غطّى تجميد للسلسلة الأسبوع الماضي.",
  "🧊 تجميدات السلسلة المحفوظة: {n}.",
  "🎉 حققت هدفك البالغ {g} ساعة.",
  "تبقّى {left} ساعة لتحقيق هدفك البالغ {g} ساعة.",
  "أسبوعك: {h} ساعات",
  "أسبوعك: حافظ على سلسلتك",
  "أسبوعك على VolunTrack",
  "فعالية واحدة خلال الأيام السبعة القادمة:",
  "{n} فعاليات خلال الأيام السبعة القادمة:",
  "{title} ({taken} من {spots} أماكن)",
  "تسجيل واحد بانتظارك.",
  "{n} تسجيلات بانتظارك.",
  "أسبوعك: تسجيلات للمراجعة",
  "أسبوعك: {n} فعاليات قادمة",
  "أسبوعك: فعالية واحدة قادمة"
 ],
 "pt": [
  "Você registrou {h} horas na semana passada.",
  "Nenhuma hora registrada na semana passada.",
  "🔥 Sequência de {n} semanas.",
  "🧊 Um congelamento de sequência cobriu a semana passada.",
  "🧊 Congelamentos de sequência guardados: {n}.",
  "🎉 Você atingiu sua meta de {g} horas.",
  "Faltam {left} horas para sua meta de {g} horas.",
  "Sua semana: {h} horas",
  "Sua semana: mantenha sua sequência",
  "Sua semana no VolunTrack",
  "1 evento nos próximos 7 dias:",
  "{n} eventos nos próximos 7 dias:",
  "{title} ({taken} de {spots} vagas)",
  "1 inscrição está esperando por você.",
  "{n} inscrições estão esperando por você.",
  "Sua semana: inscrições para revisar",
  "Sua semana: {n} eventos chegando",
  "Sua semana: 1 evento chegando"
 ],
 "fr": [
  "Vous avez enregistré {h} heures la semaine dernière.",
  "Aucune heure enregistrée la semaine dernière.",
  "🔥 Série de {n} semaines.",
  "🧊 Un gel de série a couvert la semaine dernière.",
  "🧊 Gels de série en réserve : {n}.",
  "🎉 Vous avez atteint votre objectif de {g} heures.",
  "Plus que {left} heures pour votre objectif de {g} heures.",
  "Votre semaine : {h} heures",
  "Votre semaine : gardez votre série",
  "Votre semaine sur VolunTrack",
  "1 événement dans les 7 prochains jours :",
  "{n} événements dans les 7 prochains jours :",
  "{title} ({taken} sur {spots} places)",
  "1 inscription vous attend.",
  "{n} inscriptions vous attendent.",
  "Votre semaine : inscriptions à examiner",
  "Votre semaine : {n} événements à venir",
  "Votre semaine : 1 événement à venir"
 ],
 "bn": [
  "গত সপ্তাহে আপনি {h} ঘণ্টা লগ করেছেন।",
  "গত সপ্তাহে কোনো ঘণ্টা লগ হয়নি।",
  "🔥 {n} সপ্তাহের স্ট্রিক।",
  "🧊 গত সপ্তাহটি একটি স্ট্রিক ফ্রিজ দিয়ে ঢাকা হয়েছে।",
  "🧊 জমানো স্ট্রিক ফ্রিজ: {n}।",
  "🎉 আপনি আপনার {g} ঘণ্টার লক্ষ্যে পৌঁছেছেন।",
  "আপনার {g} ঘণ্টার লক্ষ্যে আর {left} ঘণ্টা বাকি।",
  "আপনার সপ্তাহ: {h} ঘণ্টা",
  "আপনার সপ্তাহ: স্ট্রিক চালু রাখুন",
  "VolunTrack-এ আপনার সপ্তাহ",
  "আগামী ৭ দিনে ১টি ইভেন্ট:",
  "আগামী ৭ দিনে {n}টি ইভেন্ট:",
  "{title} ({spots}টির মধ্যে {taken}টি জায়গা)",
  "১টি সাইন-আপ আপনার অপেক্ষায়।",
  "{n}টি সাইন-আপ আপনার অপেক্ষায়।",
  "আপনার সপ্তাহ: দেখার মতো সাইন-আপ",
  "আপনার সপ্তাহ: {n}টি আসন্ন ইভেন্ট",
  "আপনার সপ্তাহ: ১টি আসন্ন ইভেন্ট"
 ],
 "ru": [
  "На прошлой неделе вы записали часов: {h}.",
  "На прошлой неделе часов не записано.",
  "🔥 Серия недель: {n}.",
  "🧊 Прошлую неделю покрыла заморозка серии.",
  "🧊 Заморозок серии в запасе: {n}.",
  "🎉 Вы достигли цели в {g} ч.",
  "До цели в {g} ч осталось {left} ч.",
  "Ваша неделя: {h} ч",
  "Ваша неделя: не прерывайте серию",
  "Ваша неделя в VolunTrack",
  "1 мероприятие в ближайшие 7 дней:",
  "Мероприятий в ближайшие 7 дней — {n}:",
  "{title} ({taken} из {spots} мест)",
  "Вас ждёт 1 запись.",
  "Вас ждут записи: {n}.",
  "Ваша неделя: есть записи на проверку",
  "Ваша неделя: предстоящих мероприятий — {n}",
  "Ваша неделя: 1 предстоящее мероприятие"
 ],
 "ja": [
  "先週は {h} 時間を記録しました。",
  "先週は時間の記録がありませんでした。",
  "🔥 {n} 週連続。",
  "🧊 先週はストリーク・フリーズで守られました。",
  "🧊 保存中のストリーク・フリーズ：{n} 回。",
  "🎉 {g} 時間の目標を達成しました。",
  "{g} 時間の目標まであと {left} 時間です。",
  "あなたの1週間：{h} 時間",
  "あなたの1週間：ストリークを続けよう",
  "VolunTrackでのあなたの1週間",
  "今後7日間のイベント：1件",
  "今後7日間のイベント：{n}件",
  "{title}（{spots}枠中 {taken}枠）",
  "1件の申し込みが確認を待っています。",
  "{n}件の申し込みが確認を待っています。",
  "あなたの1週間：確認待ちの申し込み",
  "あなたの1週間：今後のイベント {n}件",
  "あなたの1週間：今後のイベント 1件"
 ]
}

// Backup codes (#1716): a new set after the last one was used, and the notice
// when someone makes a new set in Settings.
// Picture key security notices (server/pictureKey.js).
const K20 = ["A picture key was set up for your account.", "The picture key was removed from your account."]
const T20 = {
  es: ["Se configuró una clave de imágenes para tu cuenta.", "Se quitó la clave de imágenes de tu cuenta."],
  vi: ["Một khóa hình ảnh đã được thiết lập cho tài khoản của bạn.", "Khóa hình ảnh đã được gỡ khỏi tài khoản của bạn."],
  zh: ["你的账号已设置图片密钥。", "你的账号已移除图片密钥。"],
  hi: ["आपके खाते के लिए एक चित्र कुंजी सेट की गई।", "आपके खाते से चित्र कुंजी हटा दी गई।"],
  ar: ["تم إعداد مفتاح صور لحسابك.", "تمت إزالة مفتاح الصور من حسابك."],
  pt: ["Uma chave de imagens foi configurada na sua conta.", "A chave de imagens foi removida da sua conta."],
  fr: ["Une clé d’images a été configurée pour votre compte.", "La clé d’images a été retirée de votre compte."],
  bn: ["আপনার অ্যাকাউন্টের জন্য একটি ছবি কী সেট করা হয়েছে।", "আপনার অ্যাকাউন্ট থেকে ছবি কী সরানো হয়েছে।"],
  ru: ["Для вашего аккаунта настроен ключ из картинок.", "Ключ из картинок удалён из вашего аккаунта."],
  ja: ["あなたのアカウントに画像キーが設定されました。", "あなたのアカウントから画像キーが削除されました。"],
}

// Picture key reset with our team's help (server/pictureKeyReset.js).
const K21 = ["Your PIN to reset your VolunTrack picture key", "The VolunTrack team is helping you reset your picture key. Tell them this PIN:", "It works for 30 minutes. If you didn’t ask for this, don’t share it.", "Reset your VolunTrack picture key", "Open this link to pick a new picture key. It works once, for 24 hours. You’ll also need your password.", "Reset my picture key", "If you didn’t ask for this, ignore this email; your picture key stays the same."]
const T21 = {
  es: ["Tu PIN para restablecer tu clave de imágenes de VolunTrack", "El equipo de VolunTrack te está ayudando a restablecer tu clave de imágenes. Diles este PIN:", "Funciona durante 30 minutos. Si no lo pediste, no lo compartas.", "Restablece tu clave de imágenes de VolunTrack", "Abre este enlace para elegir una nueva clave de imágenes. Funciona una sola vez, durante 24 horas. También necesitarás tu contraseña.", "Restablecer mi clave de imágenes", "Si no lo pediste, ignora este correo; tu clave de imágenes sigue igual."],
  vi: ["Mã PIN để đặt lại khóa hình ảnh VolunTrack của bạn", "Đội ngũ VolunTrack đang giúp bạn đặt lại khóa hình ảnh. Hãy đọc mã PIN này cho họ:", "Mã có hiệu lực trong 30 phút. Nếu bạn không yêu cầu, đừng chia sẻ.", "Đặt lại khóa hình ảnh VolunTrack của bạn", "Mở liên kết này để chọn khóa hình ảnh mới. Liên kết chỉ dùng được một lần, trong 24 giờ. Bạn cũng cần mật khẩu.", "Đặt lại khóa hình ảnh của tôi", "Nếu bạn không yêu cầu, hãy bỏ qua email này; khóa hình ảnh của bạn vẫn giữ nguyên."],
  zh: ["用于重置 VolunTrack 图片密钥的 PIN", "VolunTrack 团队正在帮你重置图片密钥。请把这个 PIN 告诉他们：", "30 分钟内有效。如果不是你本人申请，请不要分享。", "重置你的 VolunTrack 图片密钥", "打开此链接选择新的图片密钥。链接只能使用一次，24 小时内有效。你还需要输入密码。", "重置我的图片密钥", "如果不是你本人申请，请忽略此邮件；你的图片密钥不会改变。"],
  hi: ["आपकी VolunTrack चित्र कुंजी रीसेट करने का PIN", "VolunTrack टीम आपकी चित्र कुंजी रीसेट करने में मदद कर रही है। उन्हें यह PIN बताएँ:", "यह 30 मिनट तक काम करता है। अगर आपने यह नहीं माँगा, तो इसे साझा न करें।", "अपनी VolunTrack चित्र कुंजी रीसेट करें", "नई चित्र कुंजी चुनने के लिए यह लिंक खोलें। यह 24 घंटे तक, केवल एक बार काम करता है। आपको अपना पासवर्ड भी चाहिए होगा।", "मेरी चित्र कुंजी रीसेट करें", "अगर आपने यह नहीं माँगा, तो इस ईमेल को अनदेखा करें; आपकी चित्र कुंजी वैसी ही रहेगी।"],
  ar: ["رمز PIN لإعادة تعيين مفتاح الصور في VolunTrack", "يساعدك فريق VolunTrack في إعادة تعيين مفتاح الصور. أخبرهم بهذا الرمز:", "يعمل لمدة 30 دقيقة. إن لم تطلب ذلك، فلا تشاركه.", "أعد تعيين مفتاح الصور في VolunTrack", "افتح هذا الرابط لاختيار مفتاح صور جديد. يعمل مرة واحدة لمدة 24 ساعة. ستحتاج أيضًا إلى كلمة المرور.", "إعادة تعيين مفتاح الصور", "إن لم تطلب ذلك، فتجاهل هذه الرسالة؛ يبقى مفتاح الصور كما هو."],
  pt: ["Seu PIN para redefinir sua chave de imagens do VolunTrack", "A equipe do VolunTrack está ajudando você a redefinir sua chave de imagens. Diga a eles este PIN:", "Ele vale por 30 minutos. Se você não pediu isso, não compartilhe.", "Redefina sua chave de imagens do VolunTrack", "Abra este link para escolher uma nova chave de imagens. Ele funciona uma vez, por 24 horas. Você também vai precisar da sua senha.", "Redefinir minha chave de imagens", "Se você não pediu isso, ignore este e-mail; sua chave de imagens continua a mesma."],
  fr: ["Ton code PIN pour réinitialiser ta clé d’images VolunTrack", "L’équipe VolunTrack t’aide à réinitialiser ta clé d’images. Donne-leur ce code PIN :", "Il est valable 30 minutes. Si tu n’as rien demandé, ne le partage pas.", "Réinitialise ta clé d’images VolunTrack", "Ouvre ce lien pour choisir une nouvelle clé d’images. Il ne marche qu’une fois, pendant 24 heures. Il te faudra aussi ton mot de passe.", "Réinitialiser ma clé d’images", "Si tu n’as rien demandé, ignore cet e-mail ; ta clé d’images ne change pas."],
  bn: ["আপনার VolunTrack ছবি কী রিসেট করার PIN", "VolunTrack টিম আপনার ছবি কী রিসেট করতে সাহায্য করছে। তাদের এই PIN বলুন:", "এটি ৩০ মিনিট কাজ করে। আপনি না চাইলে এটি শেয়ার করবেন না।", "আপনার VolunTrack ছবি কী রিসেট করুন", "নতুন ছবি কী বাছতে এই লিংকটি খুলুন। এটি ২৪ ঘণ্টার জন্য একবারই কাজ করে। আপনার পাসওয়ার্ডও লাগবে।", "আমার ছবি কী রিসেট করুন", "আপনি না চাইলে এই ইমেলটি উপেক্ষা করুন; আপনার ছবি কী একই থাকবে।"],
  ru: ["Ваш PIN для сброса ключа из картинок VolunTrack", "Команда VolunTrack помогает вам сбросить ключ из картинок. Назовите им этот PIN:", "Он действует 30 минут. Если вы этого не просили, никому его не сообщайте.", "Сброс ключа из картинок VolunTrack", "Откройте эту ссылку, чтобы выбрать новый ключ из картинок. Она работает один раз в течение 24 часов. Также понадобится ваш пароль.", "Сбросить ключ из картинок", "Если вы этого не просили, просто проигнорируйте письмо; ваш ключ из картинок не изменится."],
  ja: ["VolunTrackの画像キーをリセットするためのPIN", "VolunTrackチームが画像キーのリセットをお手伝いしています。このPINを伝えてください：", "30分間有効です。心当たりがない場合は、誰にも伝えないでください。", "VolunTrackの画像キーをリセット", "このリンクを開いて新しい画像キーを選んでください。24時間以内に1回だけ使えます。パスワードも必要です。", "画像キーをリセットする", "心当たりがない場合は、このメールを無視してください。画像キーは変わりません。"],
}

const K17 = ["Your new VolunTrack backup codes", "You just used your last backup code to sign in, so here are 10 new ones.", "Each code works once, when you can’t use your authenticator app or passkey. Save them somewhere safe, like a password manager or on paper, then delete this email.", "New backup codes were made for your account."]
const T17 = {
  es: ["Tus nuevos códigos de respaldo de VolunTrack", "Acabas de usar tu último código de respaldo para iniciar sesión, así que aquí tienes 10 nuevos.", "Cada código sirve una sola vez, cuando no puedas usar tu app de autenticación o tu llave de acceso. Guárdalos en un lugar seguro, como un gestor de contraseñas o en papel, y luego borra este correo.", "Se crearon nuevos códigos de respaldo para tu cuenta."],
  vi: ["Mã dự phòng VolunTrack mới của bạn", "Bạn vừa dùng mã dự phòng cuối cùng để đăng nhập, nên đây là 10 mã mới.", "Mỗi mã chỉ dùng được một lần, khi bạn không thể dùng ứng dụng xác thực hoặc khóa truy cập. Hãy lưu chúng ở nơi an toàn, như trình quản lý mật khẩu hoặc trên giấy, rồi xóa email này.", "Đã tạo mã dự phòng mới cho tài khoản của bạn."],
  zh: ["你的新 VolunTrack 备用码", "你刚用最后一个备用码登录，这里是 10 个新的备用码。", "每个备用码只能用一次，在你无法使用身份验证应用或通行密钥时使用。请把它们保存在安全的地方，比如密码管理器或纸上，然后删除这封邮件。", "已为你的账号生成新的备用码。"],
  hi: ["आपके नए VolunTrack बैकअप कोड", "आपने अभी साइन इन करने के लिए अपना आखिरी बैकअप कोड इस्तेमाल किया, इसलिए ये रहे 10 नए कोड।", "हर कोड सिर्फ़ एक बार काम करता है, जब आप अपना ऑथेंटिकेटर ऐप या पासकी इस्तेमाल न कर सकें। इन्हें किसी सुरक्षित जगह रखें, जैसे पासवर्ड मैनेजर या कागज़ पर, फिर यह ईमेल मिटा दें।", "आपके खाते के लिए नए बैकअप कोड बनाए गए।"],
  ar: ["رموزك الاحتياطية الجديدة في VolunTrack", "لقد استخدمت للتو آخر رمز احتياطي لتسجيل الدخول، لذا إليك 10 رموز جديدة.", "كل رمز يعمل مرة واحدة فقط، عندما لا تستطيع استخدام تطبيق المصادقة أو مفتاح المرور. احفظها في مكان آمن، مثل مدير كلمات المرور أو على ورقة، ثم احذف هذه الرسالة.", "تم إنشاء رموز احتياطية جديدة لحسابك."],
  pt: ["Seus novos códigos de backup do VolunTrack", "Você acabou de usar seu último código de backup para entrar, então aqui estão 10 novos.", "Cada código funciona uma vez, quando você não conseguir usar seu app autenticador ou sua chave de acesso. Guarde-os em um lugar seguro, como um gerenciador de senhas ou no papel, e depois apague este e-mail.", "Novos códigos de backup foram criados para sua conta."],
  fr: ["Vos nouveaux codes de secours VolunTrack", "Vous venez d’utiliser votre dernier code de secours pour vous connecter, voici donc 10 nouveaux codes.", "Chaque code ne sert qu’une fois, quand vous ne pouvez pas utiliser votre application d’authentification ou votre clé d’accès. Gardez-les en lieu sûr, par exemple dans un gestionnaire de mots de passe ou sur papier, puis supprimez cet e-mail.", "De nouveaux codes de secours ont été créés pour votre compte."],
  bn: ["আপনার নতুন VolunTrack ব্যাকআপ কোড", "আপনি এইমাত্র সাইন ইন করতে আপনার শেষ ব্যাকআপ কোডটি ব্যবহার করেছেন, তাই এখানে ১০টি নতুন কোড দেওয়া হলো।", "প্রতিটি কোড একবারই কাজ করে, যখন আপনি আপনার অথেনটিকেটর অ্যাপ বা পাসকি ব্যবহার করতে পারেন না। এগুলো নিরাপদ কোথাও রাখুন, যেমন পাসওয়ার্ড ম্যানেজারে বা কাগজে, তারপর এই ইমেলটি মুছে ফেলুন।", "আপনার অ্যাকাউন্টের জন্য নতুন ব্যাকআপ কোড তৈরি হয়েছে।"],
  ru: ["Ваши новые резервные коды VolunTrack", "Вы только что использовали последний резервный код для входа, поэтому вот 10 новых.", "Каждый код работает один раз — когда вы не можете воспользоваться приложением-аутентификатором или ключом доступа. Сохраните их в надёжном месте, например в менеджере паролей или на бумаге, а затем удалите это письмо.", "Для вашего аккаунта созданы новые резервные коды."],
  ja: ["新しいVolunTrackのバックアップコード", "最後のバックアップコードを使ってサインインしたため、新しいコードを10個お送りします。", "各コードは1回だけ使えます。認証アプリやパスキーが使えないときに使ってください。パスワードマネージャーや紙など安全な場所に保存してから、このメールを削除してください。", "あなたのアカウントに新しいバックアップコードが作成されました。"],
}

// To parents (#1803): their child's hours approved / sent back, and the school's deadline.
const K18 = ["{name}’s hours were approved", "{name}’s hours were sent back", "Your child", "{name} has {hours} hours to go", "Due in {days} day(s) for {school}."]
const T18 = {
  es: ["Las horas de {name} fueron aprobadas", "Las horas de {name} fueron devueltas", "Tu hijo/a", "A {name} le faltan {hours} horas", "Vence en {days} día(s) para {school}."],
  vi: ["Giờ của {name} đã được duyệt", "Giờ của {name} đã bị trả lại", "Con bạn", "{name} còn thiếu {hours} giờ", "Hạn chót sau {days} ngày cho {school}."],
  zh: ["{name}的时长已获批准", "{name}的时长被退回了", "您的孩子", "{name}还差 {hours} 小时", "{school}的截止日期还有 {days} 天。"],
  hi: ["{name} के घंटे स्वीकृत हो गए", "{name} के घंटे वापस भेजे गए", "आपका बच्चा", "{name} के {hours} घंटे बाकी हैं", "{school} के लिए {days} दिन में जमा करने हैं।"],
  ar: ["تم اعتماد ساعات {name}", "أُعيدت ساعات {name}", "طفلك", "تبقّى لـ{name} {hours} ساعة", "الموعد النهائي بعد {days} يوم لـ{school}."],
  pt: ["As horas de {name} foram aprovadas", "As horas de {name} foram devolvidas", "Seu filho/sua filha", "Faltam {hours} horas para {name}", "Prazo em {days} dia(s) para {school}."],
  fr: ["Les heures de {name} ont été approuvées", "Les heures de {name} ont été renvoyées", "Votre enfant", "Il reste {hours} heures à {name}", "À rendre dans {days} jour(s) pour {school}."],
  bn: ["{name}-এর ঘণ্টা অনুমোদিত হয়েছে", "{name}-এর ঘণ্টা ফেরত পাঠানো হয়েছে", "আপনার সন্তান", "{name}-এর আর {hours} ঘণ্টা বাকি", "{school}-এর জন্য {days} দিনের মধ্যে জমা দিতে হবে।"],
  ru: ["Часы {name} подтверждены", "Часы {name} возвращены", "Ваш ребёнок", "{name} осталось {hours} ч.", "Срок для {school}: через {days} дн."],
  ja: ["{name}さんの時間が承認されました", "{name}さんの時間が差し戻されました", "お子さん", "{name}さんはあと{hours}時間です", "{school}の締め切りまであと{days}日です。"],
}

// Account paused / back on (admin Find a user).
const K19 = ["Your VolunTrack account is paused", "Hi {name},", "Hello,", "The VolunTrack team paused your account, so it can’t sign in for now. Nothing in it was deleted.", "If you think this is a mistake, contact us: {link}", "Your VolunTrack account is back on", "Your VolunTrack account isn’t paused anymore. You can sign in again: {link}"]
const T19 = {
  es: ["Tu cuenta de VolunTrack está pausada", "Hola, {name}:", "Hola:", "El equipo de VolunTrack pausó tu cuenta, así que por ahora no puedes iniciar sesión. No se borró nada.", "Si crees que es un error, escríbenos: {link}", "Tu cuenta de VolunTrack está activa de nuevo", "Tu cuenta de VolunTrack ya no está pausada. Puedes volver a iniciar sesión: {link}"],
  vi: ["Tài khoản VolunTrack của bạn đã bị tạm dừng", "Chào {name},", "Xin chào,", "Nhóm VolunTrack đã tạm dừng tài khoản của bạn, nên hiện tại bạn không thể đăng nhập. Không có gì bị xóa.", "Nếu bạn nghĩ đây là nhầm lẫn, hãy liên hệ với chúng tôi: {link}", "Tài khoản VolunTrack của bạn đã hoạt động trở lại", "Tài khoản VolunTrack của bạn không còn bị tạm dừng. Bạn có thể đăng nhập lại: {link}"],
  zh: ["你的 VolunTrack 账户已暂停", "{name}，你好：", "你好：", "VolunTrack 团队暂停了你的账户，所以你暂时无法登录。账户中的内容都没有被删除。", "如果你认为这是误会，请联系我们：{link}", "你的 VolunTrack 账户已恢复", "你的 VolunTrack 账户已不再暂停。你可以重新登录：{link}"],
  hi: ["आपका VolunTrack खाता रोका गया है", "नमस्ते {name},", "नमस्ते,", "VolunTrack टीम ने आपका खाता रोक दिया है, इसलिए अभी आप साइन इन नहीं कर सकते। इसमें से कुछ भी हटाया नहीं गया।", "अगर आपको लगता है कि यह गलती है, तो हमसे संपर्क करें: {link}", "आपका VolunTrack खाता फिर से चालू है", "आपका VolunTrack खाता अब रुका हुआ नहीं है। आप फिर से साइन इन कर सकते हैं: {link}"],
  ar: ["تم إيقاف حسابك في VolunTrack مؤقتًا", "مرحبًا {name}،", "مرحبًا،", "أوقف فريق VolunTrack حسابك مؤقتًا، لذا لا يمكنك تسجيل الدخول الآن. لم يُحذف أي شيء منه.", "إذا كنت تعتقد أن هذا خطأ، فتواصل معنا: {link}", "عاد حسابك في VolunTrack للعمل", "لم يعد حسابك في VolunTrack موقوفًا. يمكنك تسجيل الدخول مرة أخرى: {link}"],
  pt: ["Sua conta do VolunTrack está pausada", "Olá, {name},", "Olá,", "A equipe do VolunTrack pausou sua conta, então por enquanto você não pode entrar. Nada foi apagado.", "Se achar que é um engano, fale conosco: {link}", "Sua conta do VolunTrack voltou", "Sua conta do VolunTrack não está mais pausada. Você pode entrar novamente: {link}"],
  fr: ["Votre compte VolunTrack est en pause", "Bonjour {name},", "Bonjour,", "L’équipe VolunTrack a mis votre compte en pause : vous ne pouvez pas vous connecter pour le moment. Rien n’a été supprimé.", "Si vous pensez que c’est une erreur, contactez-nous : {link}", "Votre compte VolunTrack est réactivé", "Votre compte VolunTrack n’est plus en pause. Vous pouvez vous reconnecter : {link}"],
  bn: ["আপনার VolunTrack অ্যাকাউন্ট বিরতিতে রাখা হয়েছে", "নমস্কার {name},", "নমস্কার,", "VolunTrack টিম আপনার অ্যাকাউন্ট বিরতিতে রেখেছে, তাই এখন আপনি সাইন ইন করতে পারবেন না। এতে কিছুই মোছা হয়নি।", "যদি মনে করেন এটি ভুল, তাহলে আমাদের জানান: {link}", "আপনার VolunTrack অ্যাকাউন্ট আবার চালু হয়েছে", "আপনার VolunTrack অ্যাকাউন্ট আর বিরতিতে নেই। আপনি আবার সাইন ইন করতে পারেন: {link}"],
  ru: ["Ваш аккаунт VolunTrack приостановлен", "Здравствуйте, {name}!", "Здравствуйте!", "Команда VolunTrack приостановила ваш аккаунт, поэтому сейчас войти в него нельзя. Ничего не удалено.", "Если вы считаете, что это ошибка, напишите нам: {link}", "Ваш аккаунт VolunTrack снова работает", "Ваш аккаунт VolunTrack больше не приостановлен. Вы можете войти снова: {link}"],
  ja: ["VolunTrackアカウントが一時停止されました", "{name}さん、こんにちは。", "こんにちは。", "VolunTrackチームがあなたのアカウントを一時停止したため、現在サインインできません。データは削除されていません。", "間違いだと思う場合は、こちらからご連絡ください：{link}", "VolunTrackアカウントが再開されました", "VolunTrackアカウントの一時停止は解除されました。もう一度サインインできます：{link}"],
}

export const ACCOUNT_EMAIL_STRINGS = Object.fromEntries(
  Object.entries(T).map(([lang, vals]) => [lang, {
    ...Object.fromEntries(K.map((k, i) => [k, vals[i]])),
    ...Object.fromEntries(K2.map((k, i) => [k, T2[lang][i]])),
    ...Object.fromEntries(K3.map((k, i) => [k, T3[lang][i]])),
    ...Object.fromEntries(K4.map((k, i) => [k, T4[lang][i]])),
    ...Object.fromEntries(K5.map((k, i) => [k, T5[lang][i]])),
    ...Object.fromEntries(K6.map((k, i) => [k, T6[lang][i]])),
    ...Object.fromEntries(K7.map((k, i) => [k, T7[lang][i]])),
    ...Object.fromEntries(K8.map((k, i) => [k, T8[lang][i]])),
    ...Object.fromEntries(K9.map((k, i) => [k, T9[lang][i]])),
    ...Object.fromEntries(K10.map((k, i) => [k, T10[lang][i]])),
    ...Object.fromEntries(K11.map((k, i) => [k, T11[lang][i]])),
    ...Object.fromEntries(K19.map((k, i) => [k, T19[lang][i]])),
    ...Object.fromEntries(K12.map((k, i) => [k, T12[lang][i]])),
    ...Object.fromEntries(K13.map((k, i) => [k, T13[lang][i]])),
    ...Object.fromEntries(K14.map((k, i) => [k, T14[lang][i]])),
    ...Object.fromEntries(K15.map((k, i) => [k, T15[lang][i]])),
    ...Object.fromEntries(K16.map((k, i) => [k, T16[lang][i]])),
    ...Object.fromEntries(K17.map((k, i) => [k, T17[lang][i]])),
    ...Object.fromEntries(K18.map((k, i) => [k, T18[lang][i]])),
    ...Object.fromEntries(K20.map((k, i) => [k, T20[lang][i]])),
    ...Object.fromEntries(K21.map((k, i) => [k, T21[lang][i]])),
  }]),
)
