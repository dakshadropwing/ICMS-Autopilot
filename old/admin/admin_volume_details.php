<?php
include("admin_vol_action.php");
?>
<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta http-equiv="Content-Type" content="text/html; charset=utf-8" />
<title>Universal Admin</title>
<script langauge="javascript">
function post_value()
{
opener.document.f1.volwitid.value = document.f2.volid.value;
opener.document.f1.volweit.value = document.f2.cname.value;
self.close();
}
</script>

<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />
<link href="styles.css" rel="stylesheet" type="text/css" />
</head>

<body onload="first()">
  <input type="hidden" name="utp" id="utp" value="<?php $re;  ?>" />
<table width="600" border="0" align="center" cellpadding="0" cellspacing="0">
  <tr>
    <td align="center" valign="top">&nbsp;</td>
  </tr>
  <tr>
    <td align="left" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="left" valign="top"><table width="100%" border="0" cellspacing="0" cellpadding="0">
      <tr>
        <td width="27" align="left" valign="top" class="tbtoplft"></td>
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Volume Details</span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="middle" bgcolor="#F2FAFD">
        <form id="f2" name="f2" method="post" action="">
                       <table width="60%" height="158" border="0" cellpadding="0" cellspacing="0">

                         <tr>
                           <td width="28%" height="30" align="left" valign="middle" class="formtxt">Height</td>
             <td width="72%" height="30" align="left" valign="middle"><label>
                             <input name="ht" type="text" id="ht" size="15" />
							
                           </label></td>
                         </tr>
                         <tr>
                           <td height="30" align="left" valign="middle" class="formtxt">Weight</td>
             <td height="30" align="left" valign="middle"><label>
                             <input name="weit" type="text" id="weit" size="15" />
                           </label></td>
                         </tr>
                         <tr>
                           <td height="30" align="left" valign="middle" class="formtxt">Breath</td>
                           <td height="30" align="left" valign="middle"><p>
                             <label>
                             <input name="breth" type="text" id="breth" size="15" />
                             </label>
                           </p>                           </td>
                         </tr>
                         <tr>
                           <td height="30" align="left" valign="middle" class="formtxt">volume</td>
                           <td height="30" align="left" valign="middle"><label>
                          
                       
                           </label></td>
                         </tr>
                         <tr>
                           <td height="30" colspan="2" align="center" valign="middle">
                           <label>
                               
                           <input type="submit" name="cal" id="cal" value="calc" />
						   <input name="cname" type="text" id="cname" value="<?php echo $vol; ?>" size="15" />
                       		<input type="hidden" name="volid" id="volid" value="<?php echo $gen_id;  ?>" />
                           
                           </label>
                          <input type="submit" name="vol_submit" id="vol_submit" value="close" onClick="post_value();" /></td>
                         </tr>
                       </table>
                       
<?php echo $result1; ?>
                     </form>
                      
          </td>
        <td align="left" valign="top" class="tbritbg">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tbdowlft">&nbsp;</td>
        <td align="center" valign="middle" class="tbdowbg">&nbsp;</td>
        <td align="left" valign="top" class="tbdowrit">&nbsp;</td>
      </tr>
    </table></td>
  </tr>
  <tr>
    <td align="center" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="center" valign="top">&nbsp;</td>
  </tr>
</table>
</body>
</html>
