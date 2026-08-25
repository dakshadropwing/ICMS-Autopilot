<?php

include("session_making.php");
 include("tax_action.php");	

$uid=$_REQUEST['id'];
 
 $qu="select * from t_tax_details where f_tax_id='$uid'";
$sq=mysql_query($qu);
$ro=mysql_fetch_array($sq);

 $name=$ro['f_tax_desc'];
 $amount=$ro['f_percent'];
?>
<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta http-equiv="Content-Type" content="text/html; charset=utf-8" />
<title>Universal Admin</title>
<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />
<link href="styles.css" rel="stylesheet" type="text/css" />
</head>

<body>
<table width="900" border="0" align="center" cellpadding="0" cellspacing="0">
  <tr>
    <td align="center" valign="top"></td>
  </tr>
  <tr>
    <td align="left" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="left" valign="top"><table width="100%" border="0" cellspacing="0" cellpadding="0">
      <tr>
        <td width="27" align="left" valign="top" class="tbtoplft"></td>
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Tax Detail Modify</span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="middle" bgcolor="#F2FAFD">
        <form id="form1" name="form1" method="post" action="">
                       <table width="391" height="141" border="0" cellpadding="0" cellspacing="0">
                         <tr>
                           <td align="left" valign="middle" class="formtxt">Service Tax Desc</td>
                           <td align="left" valign="middle"><label>
                             <input name="desc1" type="text" id="desc1" value="<?php echo $name;?>" size="15" />
                           </label></td>
                         </tr>
                         <tr>
                           <td align="left" valign="middle" class="formtxt">Tax Amount</td>
                           <td align="left" valign="middle"><label>
                             <input name="amount1" type="text" id="amount1" value="<?php echo $amount; ?>" size="15" />
                           </label></td>
                         </tr>
                         <tr>
                           <td colspan="2" align="center" valign="middle"><label>
                             <input type="submit" name="tax_modify" id="tax_modify" value="Submit" />
                           </label></td>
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
    <td align="center" valign="top"><?php include("admin_footer.php");?></td>
  </tr>
</table>
</body>
</html>
