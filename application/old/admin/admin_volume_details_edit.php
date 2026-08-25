<?php
include("../connection.php");
include("admin_vol_action_edit.php");
 $uid=$_REQUEST['id'];
 
  $que="select * from t_volume where f_volid='$uid'";
 $sqq=mysql_query($que);
 $roq=mysql_fetch_array($sqq);
 
 $h=$roq['f_height'];
  $w=$roq['f_weight'];
  $b=$roq['f_breath'];
 $v=$roq['f_volum'];


?>
<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta http-equiv="Content-Type" content="text/html; charset=utf-8" />
<title>Universal Admin</title>
<script langauge="javascript">
function post_val()
{
opener.document.f11.volweit1.value = document.f22.cname.value;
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
        <form id="f22" name="f22" method="post" action="">
		
                       <table width="60%" height="158" border="0" cellpadding="0" cellspacing="0">

                         <tr>
                           <td width="28%" height="30" align="left" valign="middle" class="formtxt">Height</td>
             <td width="72%" height="30" align="left" valign="middle"><label>
                             <input name="ht" type="text" id="ht" size="15" value="<?php echo $h;?>" />
							
                           </label></td>
                         </tr>
                         <tr>
                           <td height="30" align="left" valign="middle" class="formtxt">Weight</td>
             <td height="30" align="left" valign="middle"><label>
                             <input name="weit" type="text" id="weit" size="15" value="<?php echo $w;?>"/>
                           </label></td>
                         </tr>
                         <tr>
                           <td height="30" align="left" valign="middle" class="formtxt">Breath</td>
                           <td height="30" align="left" valign="middle"><p>
                             <label>
                             <input name="breth" type="text" id="breth" size="15" value="<?php echo $b;?>"/>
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
                               
                           <input type="submit" name="salsub" id="salsub" value="calc" />
                           <input name="cname" type="text" id="cname" value="<?php echo $vol; ?>" size="15" />
                       
                           
                           </label>
                          <input type="submit" name="vol_modify" id="vol_modify" value="close" onClick="post_val();" /></td>
                         </tr>
                       </table>
                       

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
