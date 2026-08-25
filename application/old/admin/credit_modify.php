<?php
include('../connection.php');

$uid=$_REQUEST['id'];
 
 $qu="select * from t_credit where f_cre_id='$uid'";
$sq=mysql_query($qu);
$ro=mysql_fetch_array($sq);


 $tota=$ro['f_total_amount'];
 $dd=$ro['f_due_date'];
 $bala=$ro['f_balance_amount'];
 
?>
<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta http-equiv="Content-Type" content="text/html; charset=utf-8" />
<title>Uniex</title>
<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />
</head>

<body>
<div align="left"></div>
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
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Credit Modify</span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="left" valign="middle" bgcolor="#F2FAFD"><form id="form1" name="form1" method="post" action="">
          <br />
          <table width="55%" height="189" border="0" align="center" cellpadding="3" cellspacing="0">
            <tr>
              <td height="30" align="left" valign="middle"><span class="formtxt">Total Amount</span></td>
              <td height="30" align="left" valign="middle"><input type="text" name="tamou" id="tamou" value="<?php echo $tota ;?>" /></td>
            </tr>
            <tr>
              <td height="30" align="left" valign="middle"><span class="formtxt">Due Date</span></td>
              <td height="30" align="left" valign="middle"><input type="text" name="dd" id="dd"  value="<?php echo $dd;?>" /></td>
            </tr>
            <tr>
              <td height="30" align="left" valign="middle"><span class="formtxt">Balance Amount</span></td>
              <td height="30" align="left" valign="middle"><input type="text" name="bamou" id="bamou" value="<?php echo $bala?>" /></td>
            </tr>
            <tr>
              <td height="30" colspan="2" align="center" valign="middle"><input type="submit" name="cremodify" id="cremodify" value="Submit" /></td>
            </tr>
          </table>
<br />
                </form>          <p>&nbsp;</p>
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
