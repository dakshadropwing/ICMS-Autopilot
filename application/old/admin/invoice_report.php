<?php
include('../connection.php');
 include("session_making.php");
 ?>

<script language="JavaScript" src="calendar_eu.js"></script>
<link rel="stylesheet" href="calendar.css" />
<script language="javascript" src="showcalendar.js"></script>

<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />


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
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Invoice Reports</span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="middle" bgcolor="#F2FAFD">
        <br/><form id="form1" name="form1" method="post" action="invoice_rep_print1.php">
          <table width="300" border="0" cellspacing="0" cellpadding="0">

            <tr>
              <td width="123" height="30" align="left" valign="middle" class="formtxt">Company Name</td>
              <td width="177" height="30" align="left" valign="middle"><label>
              <select name="secusto" id="secusto">
               <option value="" selected>-[select]-</option>
                 <?php
												$qry="select * from t_cust_details";
												$sql=mysql_query($qry);
												while($rows=mysql_fetch_array($sql))
												{
												$nam=$rows['f_comp_name'];
												$idd=$rows['f_cust_id'];
												echo "<option value='$idd'>$nam</option>";												
                                            } ?>
                </select>
              </label></td>
            </tr>
            <!--<tr>
              <td height="30" align="left" valign="middle" class="formtxt">Invoice no</td>
              <td height="30" align="left" valign="middle"><label>
                <input name="awbno" type="text" id="awbno" size="15">
              </label></td>
            </tr>-->
            <tr>
              <td height="30" align="left" valign="middle" class="formtxt">From Date</td>
              <td height="30" align="left" valign="middle"><label>
                <input name="fromdat" type="text" id="fromdat" size="15" />
                <script language="JavaScript" type="text/javascript">
                                
                                new tcal ({                                
                                // form name                                
                                'formname': 'form1',                                
                                // input name                                
                                'controlname': 'fromdat'
                                 });
                                 </script>

              </label></td>
            </tr>
            <tr>
              <td height="30" align="left" valign="middle" class="formtxt">To Date</td>
              <td height="30" align="left" valign="middle"><label>
                <input name="todat" type="text" id="todat" size="15" />
					<script language="JavaScript" type="text/javascript">                    
                    new tcal ({                    
                    // form name                    
                    'formname': 'form1',                    
                    // input name                    
                    'controlname': 'todat'                    
                    });          
                                   
                    </script>

              </label></td>
            </tr>
            <tr>
              <td height="30" colspan="2" align="center" valign="middle" class="formtxt"><label>
                <input type="submit" name="search_submit" id="search_submit" value="Search" />
              </label></td>
              </tr>
          </table>
          <br />
          <br />
        </form>          </td>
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
