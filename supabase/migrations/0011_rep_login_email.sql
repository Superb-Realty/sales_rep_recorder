-- Decision awaiting approval (data-model addition): profiles.login_email, so a sales head can see which login
-- belongs to which rep. Readable only where profiles already are (own row, or heads within their scope).
alter table profiles add column login_email text;
create unique index profiles_login_email_key on profiles (lower(login_email)) where login_email is not null;
