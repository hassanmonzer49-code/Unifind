-- لتغيير رمز الموظفين: ضع الرمز الجديد بدل الحالي ثم اضغط Run
insert into public.staff_code (hash)
values (extensions.crypt('U24788249', extensions.gen_salt('bf')))
on conflict (id) do update set hash = excluded.hash;
-- لإخراج جميع الموظفين المتصلين فوراً بعد تغيير الرمز، احذف -- من السطر التالي
-- delete from public.staff;
