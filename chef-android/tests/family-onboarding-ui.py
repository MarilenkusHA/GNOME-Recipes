from pathlib import Path
src=(Path(__file__).resolve().parents[1]/'app/src/main/java/home/gnome/chef/MainActivity.java').read_text(encoding='utf-8')
def between(a,b):
    start=src.index(a)
    return src[start:src.index(b,start)]
profile=between('private void profileFamily11Content(', '// Section 5:')
guest=profile[profile.index('if(!familyCloud.hasSession())'):profile.index('if(!loaded)')]
assert 'Вход' in guest and 'Регистрация' in guest and guest.count('reviewCapsule(')==2 and 'return;' in guest
assert 'LinearLayout actions=horizontal()' in guest and guest.count('actions.addView(')==2
assert guest.index('"Вход"')<guest.index('"Регистрация"')
empty=profile[profile.index('if(family==null&&!familyCloud.multiple())'):profile.index('reviewFrame(card,9,8)')]
assert empty.count('reviewCapsule(')==2 and 'Создать семью' in empty and 'Присоединиться к семье' in empty and 'return;' in empty
assert empty.index('"Присоединиться к семье"')<empty.index('"Создать семью"')
assert 'add(card,reviewCapsule("Присоединиться к семье","family_invite",false,false' in empty
assert 'add(card,reviewCapsule("Создать семью","home",false,false' in empty
assert 'titleRow.addView(plus' not in profile and 'homeText("+"' not in profile
assert 'dp(largeLayout()?56:36)' in profile
manage=between('private void manageFamily(', 'private void logoutFamily(')
assert 'labels.add("Добавить семью");actions.add(this::addFamilyAction)' in manage
contribution=between('private void profileContribution11()', 'private void profileContributionInfo11(')
assert 'caption.addView(profileArt12("decor/profile_family_olive_left"' in contribution
assert 'caption.addView(profileArt12("decor/profile_family_olive_right"' in contribution
assert profile.index('reviewFrame(card,9,8)') < profile.index('decor/profile_family_olive_left')
assert 'Вы пока не состоите в семье' not in profile and 'Войдите, чтобы готовить вместе' not in profile
auth=between('private void accountCredentials(', 'private void accountRecovery(')
assert 'Ввести код из письма' not in auth and 'accountCode(mail,false)' in auth
assert auth.index('familyCloud.signup(')<auth.index('accountCode(mail,false)')
assert 'if(!signup)add(form,reviewCapsule("Восстановить пароль"' in auth
assert 'accountSheet(form,signup?' in auth and 'showReviewDialog(d)' in auth
sheet=between('private Dialog accountSheet(', 'private EditText accountField(')
assert 'reviewDialog(form,true)' in sheet and 'FLAG_SECURE' in sheet
buttons=between('private void accountButtons(', 'private void accountCredentials(')
assert 'LinearLayout row=horizontal()' in buttons and buttons.count('row.addView(')==2 and 'Отмена' in buttons
otp=between('private void accountCode(', 'private void familyMenu(')
assert 'Мы отправили код подтверждения на '+ '"+mail+' in otp
assert 'accountButtons(form,"Подтвердить"' in otp and 'add(form,reviewCapsule("Отправить снова"' in otp
assert otp.index('accountButtons(form,"Подтвердить"')<otp.index('add(form,reviewCapsule("Отправить снова"')
assert 'AlertDialog' not in auth and 'AlertDialog' not in otp
print('FAMILY ONBOARDING UI CONTRACT PASS')
