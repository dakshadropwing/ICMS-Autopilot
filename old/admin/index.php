<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta http-equiv="Content-Type" content="text/html; charset=utf-8" />
<link href="styleadmin.css" rel="stylesheet" type="text/css" />
<title>Uniex Admin</title>
</head>

<script language="javascript" type="text/javascript">
function saveFunction(form)
{
	form.method="post";
	form.action="index_action.php";
	form.submit();
}
</script>

<body>
<table width="1000" border="0" align="center" cellpadding="0" cellspacing="0">
  <tr>
    <td>&nbsp;</td>
  </tr>
  <tr>
    <td height="526" align="center" valign="middle"><table width="450" border="0" align="center" cellpadding="0" cellspacing="0">
      <tr>
        <td width="1" align="left" valign="top" class="lr"></td>
        <td align="left" valign="top" class="cen"><table width="100%" border="0" cellspacing="0" cellpadding="0">
          <tr>
            <td height="74" colspan="2" align="center" valign="middle"><img src="images/adminpan.jpg" alt="adminpan" width="121" height="23" /> </td>
            </tr>
          
          <tr>
            <td width="35%" align="center" valign="middle"><img src="images/log.png" alt="login" width="85" height="140" /></td>
            <td width="65%" align="left" valign="top">
                <form id="index" name="index" method="post" action="">
                      <table width="100%" height="111" border="0" cellpadding="0" cellspacing="0">
                      		<tr><td></td></tr>
                            <tr>
                              <td width="37%" height="22" align="left" valign="middle" class="username">Username</td>
                              <td width="63%" align="left" valign="middle">
                              <input name="user" type="text" id="user" /></td>
                            </tr>
                            <tr>
                              <td height="5px" colspan="2" align="left" valign="middle"></td>
                            </tr>
                            <tr>
                              <td align="left" valign="middle" class="username">Password</td>
                              <td align="left" valign="middle">
                              <input name="pass" type="password" id="pass" /></td>
                            </tr>
                            <tr>
                              <td align="left" valign="middle" class="username"></td>
                              <td align="left" valign="middle">
                              <a href="#"><img src="images/log_but.jpg" name="sub" alt="loginbutton" width="77" height="27" border="0" onClick="saveFunction(index)"/></a>
                              <a href="#"><img src="images/cancel.jpg" alt="cancelbutton" width="77" height="27" border="0" style="padding-left:5px"/></a></td>
                            </tr>
                            <tr>
                              <td colspan="2" align="center" valign="middle"></td>
                            </tr>
                      </table>
                  	<input type="hidden"  name="actionvalue" value="adminAdd"/>
                 </form><?php echo $res; ?>
            </td>
            </tr>
        </table></td>
        <td width="150" align="left" valign="top" class="lr"></td>
      </tr>      
    </table>
   </td>
  </tr>
  <tr><td>&nbsp;</td></tr>
</table>
</body>
</html>
